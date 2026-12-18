import { preview } from 'vite'
import { Builder, By, until } from 'selenium-webdriver'
import chrome from 'selenium-webdriver/chrome.js'
import { startApi } from './api.js'

const api = await startApi()
let web, driver
try {
  web = await preview({
    root: 'client', configFile: false,
    preview: { host: '127.0.0.1', port: 0, proxy: { '/api': api.url } },
  })
  const options = new chrome.Options().addArguments('--headless', '--window-size=1440,1024')
  if (process.env.CHROME_BIN) options.setChromeBinaryPath(process.env.CHROME_BIN)
  if (process.env.CHROME_NO_SANDBOX === '1') options.addArguments('--no-sandbox')
  const builder = new Builder().forBrowser('chrome').setChromeOptions(options)
  if (process.env.SELENIUM_URL) builder.usingServer(process.env.SELENIUM_URL)
  if (process.env.CHROMEDRIVER)
    builder.setChromeService(new chrome.ServiceBuilder(process.env.CHROMEDRIVER))
  driver = await builder.build()
  const find = locator => driver.wait(until.elementLocated(locator), 10000)
  const css = selector => find(By.css(selector))
  const click = async label => {
    const button = await find(By.xpath("//button[normalize-space(.)='" + label + "']"))
    await driver.wait(until.elementIsEnabled(button), 5000)
    await button.click()
  }
  async function fill(name, value) {
    const field = await css('dialog input[name="' + name + '"]')
    await field.clear()
    await field.sendKeys(value)
  }
  await driver.get('http://127.0.0.1:' + web.httpServer.address().port)
  await click('New release')
  await fill('application', 'Browser QA')
  await fill('version', '1.0.0')
  await fill('owner', 'QA')
  await driver.executeScript("arguments[0].value='2030-05-01'", await css('[name=targetDate]'))
  await click('Create release')
  await css('dialog .notice.BLOCKED')
  await fill('total', '100')
  await fill('passed', '100')
  await click('Save test results')
  await css('dialog button.wide')
  await driver.wait(until.elementTextContains(await css('dialog .notice.BLOCKED'), '100% passed'), 5000)
  await click('Checklist')
  for (const label of ['Code review','Testing','Security review','Rollback plan','Database changes verified','Documentation','Release notes']) {
    const box = await find(By.xpath("//dialog//label[starts-with(normalize-space(.),'" + label + "')]/input"))
    await driver.wait(until.elementIsEnabled(box), 5000)
    await box.click()
    await driver.wait(until.elementIsSelected(box), 5000)
  }
  await css('dialog .notice.READY')
  await click('Overview')
  await click('Save evaluation')
  await css('dialog button .badge.READY')
  await click('Bugs')
  await fill('title', 'Checkout loses payment confirmation')
  await click('Report bug')
  await css('dialog .notice.BLOCKED')
  await (await find(By.xpath("//dialog//button[normalize-space(.)='History']"))).click()
  await css('dialog button .badge.READY')
  await css('dialog .notice.BLOCKED')
  console.log('PASS: release blocked, verified, saved, then blocked by a critical bug with history intact')
} finally {
  try { await driver?.quit() } finally { api.close(); await web?.close() }
}
