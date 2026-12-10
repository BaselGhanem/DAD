import sys
from pathlib import Path
from openpyxl import load_workbook
d=Path(sys.argv[1])
for path in sorted(d.glob('*.xlsx')):
 role=path.stem
 w=load_workbook(d/(role+'.xlsx'))
 assert w['KPI Input'].freeze_panes=='A2'
 assert w['KPI Input']['E2'].fill.fgColor.rgb=='FFDFF6F1'
 w['Settings']['B4']='2026-10' if role in ('finance','commercial') else '2026-Q3'
 w['KPI Input']['E2']=12
 w['KPI Input']['F2']='fixture'
 w.save(d/(role+'-filled.xlsx'))
 if role=='finance':
  w['KPI Input']['E2']='=8+4'
  w.save(d/'finance-formula.xlsx')
