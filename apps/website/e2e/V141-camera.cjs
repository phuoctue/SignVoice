// V141 targeted variant of the shared mocked camera harness; no database/network mutations.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const filename = path.join(__dirname, 'camera-practice.cjs');
let source = fs.readFileSync(filename, 'utf8');
source = source.replace('process.env.V139_CHECK ? "V139-" : process.env.V135_CHECK ? "V135-" : "V104-"', '"V141-"');
const marker = '    if (process.env.V49_TEMPLATE) {\n      const requests =';
const targeted = '    await page.getByTestId(\'camera-open-btn\').click();\n    await page.getByTestId(\'camera-preview-controls\').waitFor();\n    await page.waitForFunction(()=>!document.querySelector(\'[data-testid="camera-start-record"]\').disabled);\n    await runAttemptAndWait(page,page.getByTestId(\'camera-result-card\'));\n    assert.equal(await page.locator(\'.cam-component-breakdown progress\').count(),3);\n    await page.locator(\'.support-advice p\').filter({hasNotText:\'?ang chu?n b?\'}).waitFor();\n    await setTheme(page,\'dark\');\n    for(const [width,height] of [[1440,900],[390,844]]){\n      await page.setViewportSize({width,height});\n      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);\n      await shot(page,`V7-CAM-result-${width}-dark`);\n    }\n    assert.deepEqual(pageErrors,[]);\n    console.log(\'V141 three bars, measured advice, dark desktop/mobile screenshots: PASS\');\n    return;\n';
source = source.replace(marker, targeted + '\n' + marker);
const harness = new Module(filename, module);
harness.filename = filename;
harness.paths = module.paths;
harness._compile(source, filename);
