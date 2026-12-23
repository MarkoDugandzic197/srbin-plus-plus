// Проверава склопљену апликацију (aplikacija/Србин++.html) у правом прегледачу.
// Тражи Playwright; ако га нема, провере се прескачу.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* прескочи */ }
const dir = new URL('../aplikacija/', import.meta.url);
const ime = readdirSync(dir).find((f) => f.endsWith('.html'));
const adresa = new URL(encodeURIComponent(ime ?? ''), dir).href;
const opcije = { skip: !chromium && 'нема Playwright-а', concurrency: true };

let pregledac;
before(async () => { pregledac = await chromium?.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }); });
after(() => pregledac?.close());

async function strana(o = {}, pre) {
  const c = await pregledac.newContext({ viewport: { width: 1280, height: 800 }, ...o });
  // Без приступа датотекама, да се испроба преузимање.
  await c.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  if (pre) await c.addInitScript(pre);
  const p = await c.newPage(), greske = [];
  p.on('pageerror', (g) => greske.push(g.message));
  await p.goto(adresa);
  await p.waitForSelector('.cm-content');
  p.tekst = () => p.evaluate(() => JSON.parse(localStorage.getItem('srbin.dokumenti'))).then((d) => d.dokumenti[d.aktivan].tekst);
  p.isprazni = async () => { await p.click('.cm-content'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); };
  p.cekaj = () => p.waitForTimeout(700); // провера и памћење су мало одложени
  p.greske = greske;
  p.kraj = async () => { assert.deepEqual(greske, []); await c.close(); };
  return p;
}

test('апликација', opcije, async (t) => {
  await Promise.all([
    t.test('латинична тастатура куца ћирилицу, а Enter увлачи и затвара блокове', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.type('program Proba;\n\nprocedura njixi(x: ceo);\npocxetak');
      await p.keyboard.press('Escape');
      await p.keyboard.press('Enter');
      await p.keyboard.type("x := 1; // sxljiva i injjekcija");
      await p.cekaj();
      assert.equal(await p.tekst(), 'програм Проба;\n\nпроцедура њиџи(џ: цео);\nпочетак\n  џ := 1; // шљива и инјекција\nкрај;');
      await p.kraj();
    }),
    t.test('F2 враћа латиницу, а у C++ блоку је латиница увек', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.type('a');
      await p.keyboard.press('F2');
      await p.keyboard.type('b');
      await p.keyboard.press('F2');
      await p.keyboard.type(' cpp HAL_Delay(5); ');
      await p.cekaj();
      assert.equal(await p.tekst(), 'аb цпп HAL_Delay(5); ');
      await p.kraj();
    }),
    t.test('грешке се виде у статусној траци, а клик води на ред', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText("програм П;\nпром\n  а: цео;\nпочетак\n  а := 1\n  а := бројка;\nкрај.");
      await p.cekaj();
      assert.match(await p.textContent('#stanje'), /1 грешка, 1 упозорење/);
      await p.click('#stanje');
      await p.click('#problemi button >> nth=0');
      assert.match(await p.textContent('#mesto'), /Ред [56]/);
      await p.kraj();
    }),
    t.test('допуњавање нуди чланове објекта после тачке', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText('програм П;\nкористи осцилоскоп;\nпром\n  осц: ТОсцилоскоп;\nпочетак\n  осц');
      await p.cekaj();
      await p.keyboard.type('.pri');
      await p.waitForSelector('.cm-tooltip-autocomplete >> text=прикажи');
      const predlozi = await p.locator('.cm-tooltip-autocomplete .cm-completionLabel').allTextContents();
      assert.ok(predlozi.includes('прикажи'), predlozi.join());
      assert.ok(!predlozi.includes('програм'));
      await p.waitForTimeout(150);
      await p.keyboard.press('Enter');
      await p.cekaj();
      assert.match(await p.tekst(), /осц\.прикажи/);
      await p.kraj();
    }),
    t.test('чување, отварање и питање пре затварања', async () => {
      const p = await strana();
      await p.isprazni();
      await p.keyboard.insertText('програм Змија;\nпочетак\nкрај.\n');
      await p.click('#nova');
      await p.isprazni();
      await p.keyboard.insertText('програм Тенк;\nпочетак\nкрај.\n');
      const [preuzeto] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+S')]);
      assert.equal(preuzeto.suggestedFilename(), 'тенк.срб');
      assert.equal(readFileSync(await preuzeto.path(), 'utf8'), 'програм Тенк;\nпочетак\nкрај.\n');
      const f = join(mkdtempSync(join(tmpdir(), 'srbin-')), 'друга.срб');
      writeFileSync(f, '\uFEFFпрограм Друга;\r\nпочетак\r\nкрај.\r\n');
      const [biraj] = await Promise.all([p.waitForEvent('filechooser'), p.click('#otvori')]);
      await biraj.setFiles(f);
      await p.waitForSelector('.kartica[data-aktivna] >> text=друга.срб');
      await p.cekaj();
      assert.equal(await p.tekst(), 'програм Друга;\nпочетак\nкрај.\n');
      assert.equal(await p.locator('.menjano').count(), 1); // само прва картица
      await p.click('.kartica >> nth=0 >> button >> nth=1');
      await p.click('#pitanje >> text=Одустани');
      assert.equal(await p.locator('.kartica').count(), 3);
      await p.click('.kartica >> nth=0 >> button >> nth=1');
      await p.click('#pitanje >> text=Не чувај');
      await p.waitForFunction(() => document.querySelectorAll('.kartica').length === 2);
      await p.cekaj();
      await p.reload();
      assert.deepEqual(await p.locator('.kartica button:first-child').allTextContents(), ['тенк.срб', 'друга.срб']);
      await p.kraj();
    }),
    t.test('сви примери су без грешака, и могу да се отворе из менија', async () => {
      const p = await strana();
      const n = readdirSync(new URL('../primeri/', import.meta.url)).filter((f) => f.endsWith('.срб')).length;
      for (let i = 0; i < n; i++) {
        await p.click('#primeri');
        await p.click(`#iskakac button >> nth=${i}`);
        assert.equal(await p.textContent('#stanje'), 'Нема грешака у писању');
      }
      assert.equal(await p.locator('.kartica').count(), n);
      await p.kraj();
    }),
    t.test('подсетник се претражује и латиницом и Паскалом, и убацује реч', async () => {
      const p = await strana();
      await p.isprazni();
      await p.fill('#trazi', 'while');
      assert.equal(await p.textContent('#spisak .rec code'), 'док');
      await p.fill('#trazi', 'TKrug');
      await p.click('#spisak .rec >> nth=0');
      await p.cekaj();
      assert.equal(await p.tekst(), 'ТКруг');
      await p.kraj();
    }),
    t.test('тражење у програму такође куца ћирилицом', async () => {
      const p = await strana();
      await p.click('.cm-content');
      await p.keyboard.press('Control+F');
      await p.keyboard.type('pomak');
      assert.equal(await p.inputValue('.cm-search [name=search]'), 'помак');
      assert.ok(await p.locator('.cm-searchMatch').count() > 1);
      assert.equal(await p.evaluate(() => document.scrollingElement.scrollTop), 0);
      await p.kraj();
    }),
    t.test('на телефону ништа не излази из екрана', async () => {
      const p = await strana({ viewport: { width: 360, height: 700 } });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
      await p.click('#podsetnik-dugme');
      await p.click('#spisak .rec >> nth=0');
      assert.equal(await p.locator('#podsetnik').isVisible(), false);
      await p.kraj();
    }),
    t.test('ради и кад прегледач не дозвољава памћење', async () => {
      const p = await strana({}, () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('нема'); } }));
      assert.ok(await p.locator('.cm-line').count() > 3);
      const spreg = await p.locator('#stanje').boundingBox();
      assert.ok(spreg.y + spreg.height <= 800, 'статусна трака мора да се види');
      await p.kraj();
    }),
  ]);
});
