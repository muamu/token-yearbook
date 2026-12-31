import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root=path.resolve(import.meta.dirname,'..');
const read=(p)=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const data=read('data/yearbook.json'), billing=read('data/billing.json'), cues=read('data/subtitles.json'), manifest=read('assets/audio/manifest.json');
let failed=0;
const ok=(cond,msg)=>{console.log(`${cond?'PASS':'FAIL'} ${msg}`); if(!cond)failed++;};
ok(cues.length===12,'12 subtitle cues');
for(const c of cues) for(const lang of ['zh','en']) ok(fs.existsSync(path.join(root,`assets/audio/voice/${lang}/${c.id}.mp3`)),`voice ${lang}/${c.id}`);
ok(fs.existsSync(path.join(root,manifest.bgm.primary)),'BGM exists');
for(const [name,m] of Object.entries(manifest.sfx)) ok(fs.existsSync(path.join(root,m.src)),`sfx ${name}`);
const srcFiles=[];
const walk=(d)=>{for(const e of fs.readdirSync(path.join(root,d),{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(p.endsWith('.js'))srcFiles.push(p);}};
walk('src');
for(const f of srcFiles){const r=spawnSync(process.execPath,['--check',path.join(root,f)],{encoding:'utf8'});ok(r.status===0,`syntax ${f}`);}
const banned=[]; for(const f of srcFiles){const s=fs.readFileSync(path.join(root,f),'utf8');for(const re of [/Math\.random\s*\(/,/Date\.now\s*\(/,/performance\.now\s*\(/])if(re.test(s))banned.push(`${f}: ${re}`);}
ok(banned.length===0,`deterministic source${banned.length?' -> '+banned.join(', '):''}`);
const totals=modelsTotal(data.models);
ok(totals>data.summary.detail_total*0.75 && totals<=data.summary.detail_total*1.05,`model aggregate sane (${totals})`);
const brands=['DeepSeek','Gemini','StepFun'].map(name=>({name,total:data.models.filter(m=>new RegExp(name,'i').test(m.model+' '+m.vendor)).reduce((s,m)=>s+m.total,0)}));
console.log('INFO dynamic brands',brands.map(b=>`${b.name} ${(b.total/totals*100).toFixed(2)}%`).join(' / '));
console.log('INFO snapshot',{total:data.summary.total,active:data.summary.active_days,calls:data.summary.calls,sessions:data.summary.total_sessions,cny:billing.apiValue.totalCny,usd:billing.apiValue.totalUsd});
function modelsTotal(models){return models.reduce((s,m)=>s+m.total,0);}
console.log(failed?`\n${failed} checks failed`:'\nAll static checks passed');
process.exitCode=failed?1:0;
