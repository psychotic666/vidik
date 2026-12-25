import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

function build(t,id='') {
  const dir=mkdtempSync(join(tmpdir(),'vidik-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const run=spawnSync(process.execPath,['.github/scripts/pages.mjs',dir],{
    env:{...process.env,YANDEX_RTB_BLOCK_ID:id},encoding:'utf8'
  });
  return {dir,run,html:(name)=>readFileSync(join(dir,name+'.html'),'utf8')};
}
test('Public pages work without an ad account',t=>{
  const {dir,run,html}=build(t);
  assert.equal(run.status,0,run.stderr);
  assert.equal(existsSync(join(dir,'placement.js')),false);
  for(const name of ['index','shows','top','privacy']){
    assert.doesNotMatch(html(name),/placement\.js|id="ad-choice"|context\.js/);
    assert.match(html(name),/class="site-links"/);
  }
  assert.equal(html('shows').match(/<details id=/g).length,32);
  assert.equal(html('shows').match(/watch\?v=/g).length,93);
  assert.match(html('top'),/Топ-10 форматов/);
});
test('One optional placement per content page, outside gameplay',t=>{
  const {run,html}=build(t,'R-A-111111-1');
  assert.equal(run.status,0,run.stderr);
  for(const name of ['index','shows','top']){
    assert.equal(html(name).match(/data-block="R-A-111111-1"/g).length,1);
    assert.ok(html(name).indexOf('id="placement"')>html(name).indexOf('</main>'));
    assert.doesNotMatch(html(name),/src="https:\/\/yandex/);
  }
  assert.doesNotMatch(html('privacy'),/placement\.js/);
});
test('Malformed configuration is rejected before publishing',t=>{
  assert.notEqual(build(t,'"><script>').run.status,0);
});
