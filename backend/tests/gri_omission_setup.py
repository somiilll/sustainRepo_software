# Setup/inspect/cleanup helper for GRI omission history tests (Org1 temp assignment, tmp_test docs)
import os, sys, uuid, json
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
ORG = "9067d872-8a3a-4ed9-8494-e3ef04952f7c"
PERIOD = "FY 2026-2027"


def uid(email):
    return db.users.find_one({"email": email}, {"_id": 0, "id": 1})["id"]


def counts():
    return {
        "gri_omissions": db.gri_omissions.count_documents({"organization_id": ORG}),
        "responses_gri": db.organization_esg_responses.count_documents({"org_id": ORG, "question_key": {"$regex": "^gri_"}}),
        "approval_requests_gri": db.approval_requests.count_documents({"organization_id": ORG, "$or": [{"entity_type": "gri_omission"}, {"entity_id": {"$regex": "^gri_"}}]}),
        "audit_gri_omission": db.audit_logs.count_documents({"organization_id": ORG, "module": "gri_omission"}),
        "qal_gri": db.question_audit_log.count_documents({"$or": [{"organization_id": ORG}, {"org_id": ORG}], "question_key": {"$regex": "^gri_"}}),
        "tmp_assign": db.esg_assignments.count_documents({"tmp_test": True}),
        "tmp_assignees": db.esg_assignment_assignees.count_documents({"tmp_test": True}),
        "tmp_resp": db.organization_esg_responses.count_documents({"tmp_test": True}),
    }


cmd = sys.argv[1]
if cmd == "inspect":
    print(json.dumps(counts(), indent=1))
    print(list(db.esg_question_configs.find({"framework": "GRI", "disclosure_id": {"$in": ["101-2", "101-1", "2-1"]}}, {"_id": 0, "question_key": 1, "disclosure_id": 1})))
    print(list(db.esg_assignments.find({"organization_id": ORG, "entity_id": {"$regex": "^gri_101"}}, {"_id": 0, "id": 1, "entity_id": 1, "reporting_period": 1})))
    print("approval settings", db.approval_settings.find_one({"organization_id": ORG}, {"_id": 0}) if "approval_settings" in db.list_collection_names() else None)
elif cmd == "setup":
    aid = str(uuid.uuid4())
    db.esg_assignments.insert_one({"id": aid, "organization_id": ORG, "entity_type": "question", "entity_id": "gri_101_2_a",
                                   "reporting_period": PERIOD, "approval_chain": [uid("goyalsomil2001+2@gmail.com"), uid("goyalsomil2001@gmail.com")], "tmp_test": True})
    db.esg_assignment_assignees.insert_one({"id": str(uuid.uuid4()), "assignment_id": aid, "user_id": uid("goyalsomil2001+1@gmail.com"), "removed_at": None, "tmp_test": True})
    print("assignment", aid)
elif cmd == "pending_resp_add":
    db.organization_esg_responses.insert_one({"org_id": ORG, "question_key": "gri_101_2_a", "reporting_year": PERIOD, "status": "pending_approval",
                                              "approval_status": "pending_approval", "value": "x", "tmp_test": True})
elif cmd == "pending_resp_del":
    print(db.organization_esg_responses.delete_many({"tmp_test": True}).deleted_count)
elif cmd == "cleanup":
    # Scoped: only disclosure 101-2 (pre-existing Org1 GRI data such as 101-1 / 91 responses is the user's and is left untouched)
    start = sys.argv[2]
    reqs = [r["id"] for r in db.approval_requests.find({"organization_id": ORG, "entity_type": "gri_omission", "entity_id": "101-2", "created_at": {"$gte": start}}, {"_id": 0, "id": 1})]
    print("approval_history", db.approval_history.delete_many({"request_id": {"$in": reqs}}).deleted_count)
    print("approval_requests", db.approval_requests.delete_many({"id": {"$in": reqs}}).deleted_count)
    print("gri_omissions", db.gri_omissions.delete_many({"organization_id": ORG, "disclosure_id": "101-2"}).deleted_count)
    print("responses tmp", db.organization_esg_responses.delete_many({"tmp_test": True}).deleted_count)
    print("qal", db.question_audit_log.delete_many({"$or": [{"organization_id": ORG}, {"org_id": ORG}], "question_key": {"$regex": "^gri_101_2"}, "timestamp": {"$gte": start}}).deleted_count)
    print("audit_logs", db.audit_logs.delete_many({"organization_id": ORG, "module": "gri_omission", "resource_id": "101-2"}).deleted_count)
    print("notifications", db.notifications.delete_many({"org_id": ORG, "metadata.request_id": {"$in": reqs}}).deleted_count)
    print("assignees", db.esg_assignment_assignees.delete_many({"tmp_test": True}).deleted_count)
    print("assignments", db.esg_assignments.delete_many({"tmp_test": True}).deleted_count)
    print(json.dumps(counts(), indent=1))
