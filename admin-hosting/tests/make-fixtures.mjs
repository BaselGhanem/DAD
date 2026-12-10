import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {downloadTemplate} from '../public/workbook.mjs';
const dir=process.argv[2];
if(!dir)throw new Error('Pass an isolated test output directory.');
for(const role of ['ceo','cfo','cco']){
 await writeFile(join(dir,role+'.xlsx'),new Uint8Array(await downloadTemplate(role).arrayBuffer()));
}
