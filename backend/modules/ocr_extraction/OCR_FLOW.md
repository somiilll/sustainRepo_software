# OCR flow

This file tells you how the OCR module reads a file and classifies each line. It agrees with the code in December 2026.

## AI models

| Task | Main model | Backup model |
|---|---|---|
| Find columns (only if the code is not sure) and read unclear rows | Claude Haiku | GPT-6.1 Terra |
| Read PDF and images, Standard | Claude Haiku | GPT-6.1 Terra |
| Read PDF and images, Deep read | Claude Sonnet | GPT-6.1 Sol |
| Write the meaning and product profile | Claude Haiku | GPT-6.1 Terra |
| Select type, activity, sector and factor list | Jev | OpenAI Decisions |
| Make the final Scope 3 factor selection | Claude Haiku | GPT-6.1 Terra |
| Search factor names by meaning | OpenAI text-embedding-3-small | None. The other search methods continue. |

The keyword rules classifier is removed. No rules give a score.

## Limits

30 files in one upload. 25 MB for each file. 50,000 rows for each spreadsheet. 10 pages for each document.

## Stage 1: Upload

1. The system reads each file one time to find facility names. All rows are examined.
2. You match the facility names, or you select a default facility.
3. For 500 lines or more, the window shows the estimated time and credits.
4. The job starts in a queue. A maximum of 3 spreadsheet jobs run at the same time.

## Stage 2: Read the lines

1. The code finds the columns from the headings. Haiku helps only if the code is not sure.
2. For each row, the code takes: description, quantity, unit, amount, currency, supplier, HSN code, date, notes, sheet title and facility. The amount can include tax (GST). This is correct.
3. A "type" or "category" column goes into the notes, if the file has one. Columns such as specification, grade, size, material group and brand go into the product details.
4. Lines with a negative quantity or amount are ignored.
5. Lines are put together if description, unit type, supplier and HSN code are the same. One group gets one decision.

## Stage 3: Use a known answer (no AI)

The process stops here if there is one of these. The first one that applies wins:

1. A confirmed answer for the same words from the same supplier.
2. A confirmed answer for the same product from the same supplier.
3. A confirmed answer for the same words from all suppliers (only if you selected "all vendors").
4. A confirmed answer for the same product in your organisation.
5. An exact factor name.
6. A remembered AI answer. It shows as "likely", not "certain".

Each confirmed answer keeps the original description, supplier, HSN code, product identity, material, specifications, factor, factor database and version, method, the person and the date. The system does not use it again if the factor version or method changed, or if the line shows a different material grade.

A platform expert (super admin) can publish a product and factor for all organisations. This is only a suggestion. The supplier and the description are not copied. There is no screen for this: use `POST /api/ocr-invoice/jobs/{job_id}/items/{item_id}/publish-mapping`.

## Stage 4: Haiku reads the product

10 lines go in each call.

- **Input:** description, HSN code and its chapter, unit, product details, notes and company data. Order, payment and delivery text is removed from the notes. No quantity, amount or supplier.
- **Output:** meaning, other names and a product profile: identity, family, material, grade or composition, form, process, dimensions, function, application and qualifier. It also says if the item is a component or part, the type of part, its function and the parent equipment. The parent equipment stays unknown unless the line names it or the part can belong to only one equipment.
- **Source of each fact:** stated in the line, from the description, from the HSN code, from company data, or unknown. The code checks "stated" claims and removes guessed dimensions.

A group of lines shares one reading. A line does not show a size or grade that its own text does not have.

Lines of the same product get one decision. "Same product" means the same name, material, stated grade, form, qualifier, function, unit type, HSN chapter and line context. Unclear lines, services and fuels stay alone.

## Stage 5: Jev selects the type of activity

- **Input:** all line data, Haiku's answer, company data and facility data.
- **Output:** the type, the place where a fuel was used and the freight direction.

| Type | Next stage |
|---|---|
| Fuel, refrigerant, industrial gas, electricity, heat, steam, water, wastewater | Stage 6A |
| Purchased goods, services, capital goods, waste, freight, travel, commute, leased assets, downstream | Stage 6B |

## Stage 6A: Scope 1, Scope 2 and water

1. Jev selects the specific activity.
2. If the score is less than 0.84, OpenAI Decisions does the classification again. Agreement increases the score. Disagreement decreases it and the line shows Check.
3. Score: 0.84 or more is certain. 0.60 to less than 0.84 is likely. Less than 0.60 is uncertain.

## Stage 6B: Scope 3

### Quantity or spend (code)

| Condition | Method |
|---|---|
| A physical factor accepts the quantity unit | Quantity based |
| No physical factor accepts the unit (frequently "pieces") | Spend based |
| The line has only an amount | Spend based |
| Freight or travel without a distance | Spend based |

### Factor list

1. The code lists all factors that agree with the type, the unit and the data.
2. These search methods run on that list: word matches, meaning (semantic) search, NAICS 2017 descriptions, parent equipment, HSN chapter, product taxonomy (material and function) and industry sectors. Jev selects a maximum of 3 sectors for purchase lists with more than 150 factors.
3. Spend factor names are NAICS titles. The file `mappings/naics_2017.json` gives each industry's code, definition, products, excluded activities and the industry that each excluded activity belongs to. Excluded products do not count as a word or meaning match. A one-word exclusion applies only to what the item is or is made of. An industry that excludes the item goes to the end of the list and has a warning. If it is selected, the line shows "Check".
4. The parent equipment search only adds factors. It has half the weight of the other searches. The preference is: exact product or part, then component or material, then parent equipment, then a broader industry.
5. The results are merged. A factor found by more methods ranks higher.
6. The long list has a maximum of 250 names. A short list keeps all factors.

### Selection

1. Jev reads the long list and gives each factor a probability.
2. The system keeps factors until they cover 95% of the probability of the factor names (not "none"): minimum 3, maximum 15. A published expert suggestion is added.
3. Haiku receives the line data and these names. It selects 1 or "none". It gives certain, likely, uncertain or guess.
4. For a quantity based line, if Haiku says "none", the system does the factor list and selection again with spend factors.
5. For a quantity factor, the code does the variant check. If the factor name needs a word that the line does not show (for example "recycled"), the system asks you.

## Stage 7: Linked lines

- **Well-to-tank line for a fuel:** the code compares the fuel name with the factor names. If there is not one answer, Jev selects the factor.
- **Energy line:** made by the code, when the organisation does not import Energy from GHG records.

## Stage 8: Checks and result (code)

The code calculates the fields and does the warning checks, for example unit, price, date, duplicate and unusual quantity.

| Label | Meaning |
|---|---|
| Ready | Certain or likely, all values present, no warning. |
| Check | There is a warning, the two models disagreed, or a value is a best guess. |
| Need input | A question is open, the classification is uncertain or guess, or a value, facility or period is missing. |
| Unreadable | The system could not read the line. |

## Stage 9: Review

1. **Approve** saves the line to GHG records.
2. **Approve teaches the system**, for single and bulk approvals. The factor is remembered for the same words and for the same product.
3. If approvals for one product have different factors, the system does not use them again until you edit one line.
4. A correction from Edit or a question is stronger than an approval.
5. After an edit or an answer, the system offers to apply the same answer to the other lines of the same product.

## Storage

| Place | Content |
|---|---|
| `ocr_ext_jobs` | Summary of each job |
| `ocr_ext_rows` | One record for each review line |
| `ocr_ext_items` | One record for each source line and its decision |
| `ocr_ext_decisions` | Remembered answers of each organisation, and the published global suggestions |
| `ocr_factor_vectors` | Meaning vector of each factor name and its NAICS product descriptions |
| `ocr_ext_checkpoints` | Saved progress of a job that did not finish |

## Known limits

- The accuracy is not measured. A test set with confirmed factors is necessary.
- Spend factors have NAICS 2017 definitions, products and exclusions. Activity factors have names only.
- Only the "type" or "category" heading that the code knows goes into the notes. Other category columns are not used.
- Water lines save water withdrawal only.

## Main code files

| File (in `modules/ocr_extraction`) | Task |
|---|---|
| `router.py` | API routes |
| `engine/extractor_core/pipeline.py` | Order of the stages |
| `engine/extractor_core/layout.py` | Columns |
| `engine/extractor_core/decider/describe.py` | Haiku reading |
| `engine/extractor_core/decider/cascade.py` | Classification and selection |
| `engine/extractor_core/decider/factors.py` | Factor lists |
| `engine/extractor_core/product.py` | Same product |
| `engine/extractor_core/learning.py` | Learning from approvals |
| `engine/extractor_core/validate.py` | Checks and labels |
| `row_store.py`, `review_page.py`, `similar.py` | Rows, review page, same answer |

## Water and waste records

Haiku reads each distinct water or waste line one time (`extractor_core/environment.py`). It uses only facts that the line shows.

- **Water:** withdrawal, discharge, consumption or recycled, with source or destination, treatment, water-stress area, water quality and "sent to another organisation".
- **Waste:** the line is always recorded as generated, with hazardous or non-hazardous type. It is also recorded as recovered or disposed only if the line says so.
- The line shows "Record: ..." with a **Change** button. If the water record or the waste type is unknown, the system asks you.
- Water lines, including wastewater charges, make an Environment record only. They are never Scope 3, and water factors (water supply, sewage and waste water treatment, bottled water) are not offered. Waste lines also keep their Scope 3 category 5 emission.
- A line is also water if its HSN code starts with 2201 (ice, 22019010, is excluded). A line that names water, wastewater, effluent or sewage is checked by Haiku. Pumps, filters, chemicals and other goods stay purchases.
- In **Edit**, you can change any main line to **Water**. A water line has a Subcategory field and the fields of that subcategory.
- Water needs a volume (m3 is accepted; 1 m3 = 1 kL). Waste needs a weight. Without a weight, only the emission is saved.
- **Edit** and **Change** show the same fields as Environment > Water for the selected subcategory (`ocr2/WaterForm.jsx`). The line fills them, and you can change or divide the values. The total is the line quantity. The Environment total rules apply.
- A water line has no price check and no spend check.

