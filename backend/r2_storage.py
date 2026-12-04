"""
Cloudflare R2 Storage Utility
S3-compatible object storage for file uploads
"""

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
import os
import uuid
from datetime import datetime
import logging

logger = logging.getLogger(__name__)

class R2Storage:
    """
    Cloudflare R2 Storage client for managing file uploads across different buckets.
    
    Bucket Types:
    - emission_evidence: For emission record evidence files
    - sinks_evidence: For carbon sinks evidence files
    - org_facility: For organization/facility attachments (including logos)
    - superadmin: For superadmin uploads (invoice history, etc.)
    """
    
    def __init__(self):
        self.account_id = os.environ.get('R2_ACCOUNT_ID')
        self.endpoint_url = os.environ.get('R2_ENDPOINT_URL')
        
        # Initialize S3 client for R2
        self.client = boto3.client(
            's3',
            endpoint_url=self.endpoint_url,
            aws_access_key_id=os.environ.get('R2_ACCESS_KEY_ID'),
            aws_secret_access_key=os.environ.get('R2_SECRET_ACCESS_KEY'),
            config=Config(
                signature_version='s3v4',
                s3={'addressing_style': 'path'}
            ),
            region_name='auto'  # R2 uses 'auto' for region
        )
        
        # Bucket mappings
        self.buckets = {
            'emission_evidence': os.environ.get('R2_BUCKET_EMISSION_EVIDENCE', 'ghg-emissions-evidence'),
            'sinks_evidence': os.environ.get('R2_BUCKET_SINKS_EVIDENCE', 'sinks-evidence'),
            'org_facility': os.environ.get('R2_BUCKET_ORG_FACILITY', 'organization-facility-data'),
            'superadmin': os.environ.get('R2_BUCKET_SUPERADMIN', 'superadmin-data'),
            'esg_records_evidence': os.environ.get('R2_BUCKET_ESG_RECORDS_EVIDENCE', 'esg-evidences-dev'),
            'esg_reporting_evidence': os.environ.get('R2_BUCKET_ESG_REPORTING_EVIDENCE', 'esg-reporting-dev'),
            'esg_metrics': os.environ.get('R2_BUCKET_ESG_METRICS', 'esg-metrics-dev'),
            'mis_reports': os.environ.get('R2_BUCKET_MIS_REPORTS'),
            'repo_pilot': os.environ.get('R2_BUCKET_REPO_PILOT', 'repo-pilot-dev'),
            'ai_documents': os.environ.get('R2_BUCKET_AI_DOCUMENTS') or os.environ.get('R2_BUCKET_REPO_PILOT', 'repo-pilot-dev'),
            'software_images': os.environ.get('R2_BUCKET_SOFTWARE_IMAGES', 'software-image-dev'),
            'ocr_temp': os.environ.get('R2_BUCKET_OCR_TEMP', 'ocr-temp-invoices')
            , 'supplier_assessment': os.environ.get('R2_BUCKET_SUPPLIER_ASSESSMENT')
            , 'framework_reports': os.environ.get('R2_BUCKET_FRAMEWORK_REPORTS', 'framework-reports-dev')
        }
    
    def _get_bucket(self, bucket_type: str) -> str:
        """Get bucket name from bucket type"""
        bucket = self.buckets.get(bucket_type)
        if not bucket:
            raise ValueError(f"Invalid bucket type: {bucket_type}. Valid types: {list(self.buckets.keys())}")
        return bucket
    
    @staticmethod
    def _sanitize_path(value: str | None) -> str:
        """Return a traversal-safe R2 path while preserving intentional nesting."""
        parts = []
        for raw_part in str(value or "").strip("/").split("/"):
            normalized = raw_part.strip()
            if not normalized or normalized in {".", ".."}:
                continue
            safe_part = "".join(
                char if char.isalnum() or char in "-_" else "_"
                for char in normalized
            ).strip("_")
            if safe_part:
                parts.append(safe_part)
        return "/".join(parts)

    def _generate_unique_key(
        self,
        filename: str,
        folder: str = None,
        organization_id: str = None,
        subfolder: str = None,
    ) -> str:
        """Generate a unique key using the immutable organization ID."""
        file_ext = filename.split('.')[-1] if '.' in filename else ''
        unique_id = str(uuid.uuid4())
        timestamp = datetime.now().strftime('%Y%m%d')
        
        base_name = f"{unique_id}.{file_ext}" if file_ext else unique_id
        path_parts = [
            self._sanitize_path(folder),
            self._sanitize_path(organization_id),
            self._sanitize_path(subfolder),
            timestamp,
            base_name,
        ]
        return "/".join(part for part in path_parts if part)

    def initiate_multipart_upload(
        self,
        filename: str,
        bucket_type: str,
        content_type: str,
        folder: str = None,
        organization_id: str = None,
        subfolder: str = None,
    ) -> dict:
        bucket = self._get_bucket(bucket_type)
        key = self._generate_unique_key(filename, folder, organization_id, subfolder)
        result = self.client.create_multipart_upload(Bucket=bucket, Key=key, ContentType=content_type)
        return {"bucket": bucket, "key": key, "upload_id": result["UploadId"]}

    def sign_multipart_part(self, bucket_type: str, key: str, upload_id: str, part_number: int) -> str:
        return self.client.generate_presigned_url(
            "upload_part",
            Params={"Bucket": self._get_bucket(bucket_type), "Key": key, "UploadId": upload_id, "PartNumber": part_number},
            ExpiresIn=3600,
            HttpMethod="PUT",
        )

    def complete_multipart_upload(self, bucket_type: str, key: str, upload_id: str, parts: list[dict]) -> dict:
        bucket = self._get_bucket(bucket_type)
        try:
            result = self.client.complete_multipart_upload(
                Bucket=bucket, Key=key, UploadId=upload_id,
                MultipartUpload={"Parts": parts},
            )
        except ClientError as error:
            if error.response.get("Error", {}).get("Code") != "NoSuchUpload":
                raise
            result = {}
        head = self.client.head_object(Bucket=bucket, Key=key)
        return {"etag": result.get("ETag"), "file_size": head.get("ContentLength", 0)}

    def abort_multipart_upload(self, bucket_type: str, key: str, upload_id: str) -> None:
        self.client.abort_multipart_upload(Bucket=self._get_bucket(bucket_type), Key=key, UploadId=upload_id)

    def download_to_path(self, bucket_type: str, key: str, destination: str) -> None:
        self.client.download_file(self._get_bucket(bucket_type), key, destination)
    
    async def upload_file(
        self, 
        file_content: bytes, 
        filename: str, 
        bucket_type: str, 
        content_type: str,
        folder: str = None,
        metadata: dict = None,
        organization_id: str = None,
        subfolder: str = None,
        object_key: str = None,
    ) -> dict:
        """
        Upload file to appropriate R2 bucket
        
        Args:
            file_content: File bytes
            filename: Original filename
            bucket_type: One of 'emission_evidence', 'sinks_evidence', 'org_facility', 'superadmin'
            content_type: MIME type of the file
            folder: Optional folder/prefix for organizing files
            metadata: Optional metadata to store with the file
            organization_id: Immutable organization ID used as the path prefix
            subfolder: Optional path placed after the organization ID
        
        Returns:
            dict with bucket, key, and file info
        """
        try:
            # Validate file before upload
            from shared.security import ALLOWED_EXTENSIONS, MAX_FILE_SIZE, ALLOWED_MIME_PREFIXES
            import os as _os
            ext = _os.path.splitext(filename)[1].lower()
            training_extensions = {'.mp3', '.mp4', '.wav', '.webm', '.m4a', '.aac', '.ogg', '.flac'}
            is_training_upload = bucket_type == 'supplier_assessment'
            if ext and ext not in ALLOWED_EXTENSIONS and not (is_training_upload and ext in training_extensions):
                return {"error": f"File type '{ext}' not allowed"}
            max_file_size = 500 * 1024 * 1024 if is_training_upload else MAX_FILE_SIZE
            if len(file_content) > max_file_size:
                return {"error": f"File too large. Max {max_file_size // (1024*1024)}MB"}
            is_training_media = content_type.startswith(('audio/', 'video/')) if content_type else False
            if content_type and not any(content_type.startswith(p) for p in ALLOWED_MIME_PREFIXES) and not (is_training_upload and is_training_media):
                return {"error": f"Content type '{content_type}' not allowed"}

            bucket = self._get_bucket(bucket_type)
            if object_key:
                key = object_key.strip("/")
                if not key or ".." in key.split("/"):
                    raise ValueError("Invalid object storage key")
            else:
                key = self._generate_unique_key(filename, folder, organization_id, subfolder)
            
            logger.info(
                "[R2_UPLOAD] Starting: bucket=%s, key=%s, size=%s, organization_id=%s",
                bucket,
                key,
                len(file_content),
                organization_id,
            )
            
            # Prepare upload parameters
            upload_params = {
                'Bucket': bucket,
                'Key': key,
                'Body': file_content,
                'ContentType': content_type
            }
            
            # Add metadata if provided - sanitize to ASCII only for S3 compatibility
            if metadata:
                sanitized_metadata = {}
                for k, v in metadata.items():
                    # Convert to string and replace non-ASCII chars with underscore
                    sanitized_value = ''.join(c if ord(c) < 128 else '_' for c in str(v))
                    sanitized_metadata[k] = sanitized_value
                upload_params['Metadata'] = sanitized_metadata
            
            # Upload to R2
            self.client.put_object(**upload_params)
            
            # Generate a presigned URL for access
            url = self.client.generate_presigned_url(
                'get_object',
                Params={'Bucket': bucket, 'Key': key},
                ExpiresIn=604800,  # 7 days
            )
            
            logger.info(f"[R2_UPLOAD] Success: {bucket}/{key}")
            
            return {
                'success': True,
                'bucket': bucket,
                'bucket_type': bucket_type,
                'key': key,
                'url': url,
                'original_filename': filename,
                'content_type': content_type,
                'file_size': len(file_content),
                'uploaded_at': datetime.now().isoformat()
            }
            
        except ClientError as e:
            logger.error(f"R2 upload error: {e}")
            raise Exception(f"Failed to upload file to R2: {str(e)}")
        except Exception as e:
            logger.error(f"Upload error: {e}")
            raise
    
    async def get_file(self, bucket_type: str, key: str) -> tuple:
        """
        Get file from R2 bucket
        
        Args:
            bucket_type: Bucket type identifier
            key: File key in the bucket
        
        Returns:
            Tuple of (file_content, content_type)
        """
        try:
            bucket = self._get_bucket(bucket_type)
            response = self.client.get_object(Bucket=bucket, Key=key)
            content = response['Body'].read()
            content_type = response.get('ContentType', 'application/octet-stream')
            return content, content_type
            
        except ClientError as e:
            if e.response['Error']['Code'] == 'NoSuchKey':
                raise FileNotFoundError(f"File not found: {key}")
            logger.error(f"R2 get error: {e}")
            raise Exception(f"Failed to get file from R2: {str(e)}")
    
    async def delete_file(self, bucket_type: str, key: str) -> bool:
        """
        Delete file from R2 bucket
        
        Args:
            bucket_type: Bucket type identifier
            key: File key in the bucket
        
        Returns:
            True if deleted successfully
        """
        try:
            bucket = self._get_bucket(bucket_type)
            self.client.delete_object(Bucket=bucket, Key=key)
            logger.info(f"File deleted: {bucket}/{key}")
            return True
            
        except ClientError as e:
            logger.error(f"R2 delete error: {e}")
            raise Exception(f"Failed to delete file from R2: {str(e)}")
    
    def generate_presigned_url(
        self, 
        bucket_type: str, 
        key: str, 
        expiration: int = 3600,
        response_content_disposition: str = None
    ) -> str:
        """
        Generate presigned URL for private file access
        
        Args:
            bucket_type: Bucket type identifier
            key: File key in the bucket
            expiration: URL expiration time in seconds (default 1 hour)
            response_content_disposition: Optional content disposition header
        
        Returns:
            Presigned URL string
        """
        try:
            bucket = self._get_bucket(bucket_type)
            
            params = {
                'Bucket': bucket,
                'Key': key
            }
            
            if response_content_disposition:
                params['ResponseContentDisposition'] = response_content_disposition
            
            url = self.client.generate_presigned_url(
                'get_object',
                Params=params,
                ExpiresIn=expiration
            )
            
            return url
            
        except ClientError as e:
            logger.error(f"R2 presigned URL error: {e}")
            raise Exception(f"Failed to generate presigned URL: {str(e)}")
    
    async def file_exists(self, bucket_type: str, key: str) -> bool:
        """
        Check if file exists in R2 bucket
        
        Args:
            bucket_type: Bucket type identifier
            key: File key in the bucket
        
        Returns:
            True if file exists
        """
        try:
            bucket = self._get_bucket(bucket_type)
            self.client.head_object(Bucket=bucket, Key=key)
            return True
        except ClientError as e:
            if e.response['Error']['Code'] == '404':
                return False
            raise
    
    async def get_file_info(self, bucket_type: str, key: str) -> dict:
        """
        Get file metadata from R2
        
        Args:
            bucket_type: Bucket type identifier
            key: File key in the bucket
        
        Returns:
            Dict with file metadata
        """
        try:
            bucket = self._get_bucket(bucket_type)
            response = self.client.head_object(Bucket=bucket, Key=key)
            
            return {
                'key': key,
                'bucket': bucket,
                'content_type': response.get('ContentType'),
                'content_length': response.get('ContentLength'),
                'last_modified': response.get('LastModified').isoformat() if response.get('LastModified') else None,
                'metadata': response.get('Metadata', {})
            }
            
        except ClientError as e:
            if e.response['Error']['Code'] == '404':
                raise FileNotFoundError(f"File not found: {key}")
            raise


# Singleton instance
_r2_storage = None

def get_r2_storage() -> R2Storage:
    """Get or create R2Storage singleton instance"""
    global _r2_storage
    if _r2_storage is None:
        _r2_storage = R2Storage()
    return _r2_storage
