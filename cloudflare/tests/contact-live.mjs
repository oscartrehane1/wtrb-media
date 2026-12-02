// Explicitly authorised owner-only acceptance enquiry; never run with bulk recipients.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({headless:true}),page=await browser.newPage({reducedMotion:'reduce'}),origin='https://wtrb-media-staging.oscartrehane.workers.dev';
try{
 await page.goto(origin+'/#contact',{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'Send project enquiry'}).click();
 await page.getByText('Enter your name.',{exact:true}).waitFor();
 assert.equal(await page.locator('#enquiry-name').evaluate(el=>el===document.activeElement),true);
 await page.locator('#enquiry-name').fill('CLOUDFLARE STAGING ACCEPTANCE TEST');
 await page.locator('#enquiry-company').fill('WtRB Media — internal test only');
 await page.locator('#enquiry-email').fill('oscar@wtrbmedia.co.uk');
 await page.getByRole('radio',{name:'Film production',exact:true}).check();
 await page.locator('#enquiry-description').fill('CLOUDFLARE-STAGING-ACCEPTANCE-20261202. This is a clearly labelled internal website acceptance test, not a client brief. No sales or marketing action is required.');
 await page.locator('#enquiry-privacy').check();
 const response=page.waitForResponse(r=>r.url()===origin+'/api/enquiries'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Send project enquiry'}).click();const r=await response;
 const result={observedAt:new Date().toISOString(),origin,httpStatus:r.status(),fieldValidation:true,firstErrorFocus:true,ownerOnly:true};
 await writeFile(new URL('../test-results/contact-live.json',import.meta.url),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));assert.equal(r.status(),200);
 await page.getByText(/Thanks for getting in touch/).waitFor();
}finally{await browser.close();}
