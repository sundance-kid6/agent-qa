"""Import Finn's proposal without treating its claims as verified ground truth.
Requires pypdf. Usage: python scripts/import-equipment-pdf.py INPUT_PDF
"""
import hashlib,json,re,sys
from pathlib import Path
from pypdf import PdfReader
source=Path(sys.argv[1]);reader=PdfReader(source)
text=re.sub(r'\s+',' ',' '.join(p.extract_text() or '' for p in reader.pages))
text=text.translate(str.maketrans({'\ue088':'-','\ue092':':','\ue081':'(','\ue082':')','\ue089':'–','\ue098':"'"}))
section=text[text.index('2. 10 Seed'):text.index('3. 20 Fixed')]
section=section.replace('SKU ID Brand & Model Category Real Manufacturer Specs Current Unoptimized Listing State (Simulated Failure Reason) Target Shopify Metafields ','')
questions,_=json.JSONDecoder().raw_decode(text[text.index('[',text.index('4. JSON')):])
products=[]
for chunk in re.split(r'(?=SKU-\d{3})',section)[1:]:
 sku=chunk[:7]
 target=chunk.index('specs.category:')
 fields={}
 for name,value in re.findall(r'(specs\.\w+):\s*(.*?)(?=specs\.\w+:|$)',chunk[target:]):
  value=value.strip()
  try: value=json.loads(value)
  except json.JSONDecodeError: pass
  fields[name]=value
 intro=chunk[:target]
 stops=[intro.find(m) for m in ['Description lists','Description uses','Title says','Product text states','Product title','Title contains','Search for'] if intro.find(m)>=0]
 raw=intro[:min(stops)] if stops else intro
 title=raw[7:raw.index('Voltage:')].strip()
 products.append({'sku':sku,'title':title,'sourceText':raw[raw.index('Voltage:'):].strip(),'proposedMetafields':fields,'verification':'pending_manufacturer_review'})
assert len(products)==10 and len(questions)==20
assert len({p['sku'] for p in products})==10
out=Path('app/fixtures/equipment-option2.proposed.json')
out.write_text(json.dumps({'schemaVersion':'equipment-proposed-v1','sourceFile':source.name,'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'sourcePages':len(reader.pages),'status':'proposed_not_golden','baselineFailureModes':'Hypotheses supplied in the PDF, not measured failures.','products':products,'questions':questions},indent=2)+'\n')
print(f'Imported {len(products)} products and {len(questions)} questions to {out}')
