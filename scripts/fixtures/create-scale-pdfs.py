"""Generate 100 synthetic, five-page supplier PDFs matching the scale catalog.
Requires reportlab. No network requests or paid AI calls.
"""
import json, pathlib, sys
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from pypdf import PdfReader
root = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/agentready-scale-fixtures')
products=json.loads((root/'catalog-manifest.json').read_text())
(root/'pdfs').mkdir(exist_ok=True)
records=[]
policy='Unused standard items: 30 days after delivery. RMA required. 20% restocking fee.'
policy2='Buyer pays return shipping unless supplier error. Custom-fabricated items are non-returnable.'
for d in range(100):
    target=root/'pdfs'/f'supplier-{d+1:03d}.pdf'
    c=canvas.Canvas(str(target),pagesize=(612,792))
    models=[]
    for page in range(1,6):
        c.setFillColor(HexColor('#153F35'));c.rect(0,715,612,77,fill=1,stroke=0)
        c.setFillColor(HexColor('#FFFFFF'));c.setFont('Helvetica-Bold',17)
        c.drawString(36,754,f'AgentReady | Supplier {d+1:03d}')
        c.setFont('Helvetica',9);c.drawString(36,733,'SYNTHETIC QA DATA - NOT FOR SALE - NOT MANUFACTURER CLAIMS')
        c.setFillColor(HexColor('#172B25'))
        for n,p in enumerate(products[d*100+(page-1)*20:d*100+page*20]):
            y=695-n*27
            c.setFont('Helvetica-Bold',9);c.drawString(36,y,p['title'])
            spec=p['text'].split(f"Model {p['model']}. ",1)[1].split(' Unused standard products',1)[0]
            c.setFont('Helvetica',8);c.drawString(36,y-11,spec)
            models.append({'sku':p['model'],'page':page,'quote':p['title']})
        c.setStrokeColor(HexColor('#D7E3DB'));c.line(36,141,576,141)
        c.setFont('Helvetica-Bold',9);c.drawString(36,123,'TEST RETURN POLICY')
        c.setFont('Helvetica',8);c.drawString(36,108,policy);c.drawString(36,95,policy2)
        c.drawString(36,50,f'Supplier {d+1:03d} | Page {page} of 5 | Model specifications intentionally vary')
        c.showPage()
    c.save()
    reader=PdfReader(str(target))
    pages=[{'page':i+1,'text':p.extract_text(),'readable':True} for i,p in enumerate(reader.pages)]
    assert len(pages)==5 and all(len(p['text'])<=8000 for p in pages)
    assert sum(len(p['text']) for p in pages)<=20000
    records.append({'fileName':target.name,'method':'pdf_text','model':'synthetic-ground-truth','extraction':{'pages':pages,'models':models,'facts':[],'warnings':['Synthetic test fixtures. Not real supplier specifications.']}})
(root/'document-records.json').write_text(json.dumps(records))
print(json.dumps({'pdfs':len(records),'pages':sum(len(r['extraction']['pages']) for r in records),'products':sum(len(r['extraction']['models']) for r in records)}))
