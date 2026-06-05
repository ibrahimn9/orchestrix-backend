import json
import re
import os

# Get script directory
script_dir = os.path.dirname(os.path.abspath(__file__))
backend_dir = os.path.dirname(script_dir)

# Read wilayas file
wilayas_path = os.path.join(backend_dir, 'src/modules/customers/data/wilayas.ts')
with open(wilayas_path, 'r', encoding='utf-8') as f:
    wilayas_content = f.read()

# Extract JSON array from TypeScript export
wilayas_match = re.search(r'export const wilayasData = \[(.*?)\]\s*;', wilayas_content, re.DOTALL)
if not wilayas_match:
    raise Exception("Could not find wilayasData array in wilayas.ts")
wilayas_json_str = '[' + wilayas_match.group(1) + ']'
wilayas_data = json.loads(wilayas_json_str)

# Read communes file
communes_path = os.path.join(backend_dir, 'src/modules/customers/data/communes.ts')
with open(communes_path, 'r', encoding='utf-8') as f:
    communes_content = f.read()

# Extract JSON array from TypeScript export
communes_match = re.search(r'export const communesData = \[(.*?)\]\s*;', communes_content, re.DOTALL)
if not communes_match:
    raise Exception("Could not find communesData array in communes.ts")
communes_json_str = '[' + communes_match.group(1) + ']'
communes_data = json.loads(communes_json_str)

print(f'Loaded {len(wilayas_data)} wilayas and {len(communes_data)} communes')

# Group communes by wilaya_id
communes_by_wilaya = {}
for commune in communes_data:
    wilaya_id = commune['wilaya_id']
    if wilaya_id not in communes_by_wilaya:
        communes_by_wilaya[wilaya_id] = []
    communes_by_wilaya[wilaya_id].append(commune)

# Merge wilayas with their communes
wilayas_with_communes = []
for wilaya in wilayas_data:
    wilaya_copy = wilaya.copy()
    wilaya_copy['communes'] = communes_by_wilaya.get(wilaya['id'], [])
    wilayas_with_communes.append(wilaya_copy)

# Write to JSON file
output_path = os.path.join(backend_dir, '../template-frontend/src/data/wilayas.json')
os.makedirs(os.path.dirname(output_path), exist_ok=True)
with open(output_path, 'w', encoding='utf-8') as f:
    json.dump(wilayas_with_communes, f, ensure_ascii=False, indent=2)

print(f'[OK] Successfully generated wilayas.json with {len(wilayas_with_communes)} wilayas')
print(f'[OK] Total communes distributed across wilayas')
print(f'[OK] Output: {output_path}')

# Show sample
sample_wilaya = wilayas_with_communes[0]
print(f'[OK] Sample: {sample_wilaya["name"]} has {len(sample_wilaya["communes"])} communes')
