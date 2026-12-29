import assert from 'node:assert/strict'

// Standalone file: no classroom database or server should be required.
export async function testTrialSheet(browser){
  const context=await browser.newContext({locale:'zh-CN',offline:true,acceptDownloads:true})
  try{
    const page=await context.newPage(),issues=[]
    page.setDefaultTimeout(6000)
    page.on('pageerror',e=>issues.push(e.message))
    page.on('request',req=>{if(/^https?:/.test(req.url()))issues.push('登记表试图联网')})
    await page.goto(new URL('../tools/教师试讲登记.html',import.meta.url).href)
    const $=id=>page.locator('#'+id)
    assert.equal(await $('stage button').count(),3)
    assert.equal(await $('numbers button').count(),10)
    await $('ref').fill('匿名 01')
    await $('fresh').selectOption('是')
    await $('method').fill('先通分')
    await $('minutes').fill('2.5')
    for(const id of ['math','level','image','voice','reveal'])await $(id).selectOption('通过')
    await $('result').selectOption('确认后可直接用')
    assert.match(await $('totals').innerText(),/1 \/ 30/)
    await $('reveal').selectOption('未解决')
    assert.match(await $('totals').innerText(),/0 \/ 30/)
    await $('result').selectOption('转人工')
    await $('changes').fill('提前显示了答案')
    assert.match(await $('totals').innerText(),/1 \/ 30/)
    assert.doesNotMatch(await $('totals').innerText(),/2\.5 分钟/)
    await $('next').click()
    await $('ref').fill('未完成项')
    const download=page.waitForEvent('download')
    await $('save').click()
    const file=await (await download).path()
    await page.reload()
    await $('file').setInputFiles(file)
    await $('io').filter({hasText:'已恢复 1 条'}).waitFor()
    assert.equal(await $('ref').inputValue(),'未完成项')
    await $('file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')})
    await $('io').filter({hasText:'格式不符'}).waitFor()
    assert.equal(await $('ref').inputValue(),'未完成项')
    assert.deepEqual(issues,[])
    console.log('✓ 匿名试讲登记、转人工分类与断网导入导出')
  }finally{await context.close()}
}
