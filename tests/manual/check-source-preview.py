import asyncio,json,argparse
from pathlib import Path
from playwright.async_api import async_playwright
parser=argparse.ArgumentParser(description='출처 미리보기 실제 ChatArea 브라우저 회귀 (모델 호출 0)')
parser.add_argument('--url',default='http://localhost:3100/dev/source-bar-preview')
parser.add_argument('--output-dir',default='/tmp/source-preview-check')
args=parser.parse_args()
BASE=args.url
OUTPUT=Path(args.output_dir)
OUTPUT.mkdir(parents=True,exist_ok=True)
results=[]
async def record(name, ok, detail=''):
    results.append({'test':name,'pass':bool(ok),'detail':detail})
    print(json.dumps(results[-1],ensure_ascii=False),flush=True)
async def actual(page):
    # 외부 CDN/폰트 지연을 제외하고 로컬 인터랙션만 검증한다.
    await page.route('https://**/*', lambda route: route.abort())
    await page.goto(BASE,wait_until='domcontentloaded',timeout=120000)
    block=page.locator('[data-testid="actual-message-preview"]')
    chip=block.locator('a[aria-haspopup="dialog"]').first
    await chip.wait_for()
    await chip.scroll_into_view_if_needed()
    await page.wait_for_timeout(350)
    return block,chip
async def swipe(page,amount,cancel=False):
    await page.locator('[role="dialog"] .touch-none').evaluate('''(el,args)=>{
      const touch=(y)=>new Touch({identifier:1,target:el,clientX:100,clientY:y});
      el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch(100)]}));
      el.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,touches:[touch(100+args.amount)]}));
      el.dispatchEvent(new TouchEvent(args.cancel?'touchcancel':'touchend',{bubbles:true,touches:[],changedTouches:[touch(100+args.amount)]}));
    }''',{'amount':amount,'cancel':cancel})
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True,args=['--disable-dev-shm-usage','--no-sandbox'])
  for width in [393,640,767,768]:
   context=await browser.new_context(viewport={'width':width,'height':852},has_touch=True,is_mobile=True,reduced_motion='reduce')
   page=await context.new_page();block,chip=await actual(page)
   before=await block.locator('main').evaluate('(e)=>e.scrollTop')
   await chip.click();dialog=page.get_by_role('dialog');await dialog.wait_for();before=await block.locator('main').evaluate('(e)=>e.scrollTop')
   box=await dialog.bounding_box()
   await record(f'layout-{width}',abs(box['y']+box['height']-852)<3 if width<768 else box['y']>30,str(box))
   await record(f'lock-{width}',await block.locator('main').evaluate('(e)=>e.style.overflow')=='hidden')
   await page.keyboard.press('Shift+Tab');await record(f'focus-trap-{width}',await dialog.evaluate('(e)=>e.contains(document.activeElement)'))
   await page.keyboard.press('Escape');await dialog.wait_for(state='detached');await page.wait_for_timeout(50)
   after=await block.locator('main').evaluate('(e)=>e.scrollTop'); focused=await chip.evaluate('(e)=>document.activeElement===e'); await record(f'restore-{width}', focused and abs(after-before)<2, f'focus={focused} scroll={before}->{after}')
   if width==393:
    await chip.click();await dialog.wait_for();await dialog.get_by_role('button',name='전체 출처',exact=False).click()
    await page.wait_for_timeout(80);await record('handoff-lock',await block.locator('main').evaluate('(e)=>e.style.overflow')=='hidden')
    await page.keyboard.press('Escape');await page.wait_for_timeout(80)
    await record('handoff-focus',await chip.evaluate('(e)=>document.activeElement===e'))
    await block.get_by_role('button',name='스트리밍 모의',exact=False).click();await page.wait_for_timeout(600)
    await chip.scroll_into_view_if_needed();await chip.click();await dialog.wait_for()
    top=await block.locator('main').evaluate('(e)=>e.scrollTop');await page.wait_for_timeout(1100)
    await record('stream-lock',abs(await block.locator('main').evaluate('(e)=>e.scrollTop')-top)<2)
    await page.keyboard.press('Escape');await page.wait_for_timeout(80)
    await block.get_by_role('button',name='스트리밍 모의',exact=False).click()
    await chip.click();await dialog.wait_for();await swipe(page,30);await page.wait_for_timeout(50)
    await record('swipe-30',await dialog.count()==1 and await dialog.evaluate('(e)=>getComputedStyle(e).transform')=='matrix(1, 0, 0, 1, 0, 0)')
    await swipe(page,80,cancel=True);await page.wait_for_timeout(50);await record('touch-cancel',await dialog.count()==1)
    await swipe(page,80);await page.wait_for_timeout(80);await record('swipe-80',await dialog.count()==0)
    await page.screenshot(path=str(OUTPUT/'mobile.png'))
   await context.close()
  context=await browser.new_context(viewport={'width':1280,'height':900},reduced_motion='reduce')
  page=await context.new_page();block,chip=await actual(page)
  await chip.focus();await page.keyboard.press('ArrowDown');dialog=page.get_by_role('dialog');await dialog.wait_for();await page.wait_for_timeout(250)
  await record('desktop-keyboard',await dialog.evaluate('(e)=>e.contains(document.activeElement)'))
  await page.keyboard.press('Escape');await page.wait_for_timeout(250);await record('desktop-escape',await dialog.count()==0 and await chip.evaluate('(e)=>document.activeElement===e'))
  await chip.hover();await dialog.wait_for();await dialog.hover();await page.wait_for_timeout(250);await record('desktop-hover-bridge',await dialog.count()==1)
  await page.screenshot(path=str(OUTPUT/'desktop.png'))
  await page.mouse.click(10,10);await page.wait_for_timeout(100);await record('desktop-outside',await dialog.count()==0)
  await chip.hover();await dialog.wait_for();await page.set_viewport_size({'width':1100,'height':900});await page.wait_for_timeout(100);await record('desktop-resize',await dialog.count()==0)
  await context.close()
  context=await browser.new_context(viewport={'width':852,'height':393},has_touch=True,is_mobile=True,reduced_motion='no-preference')
  page=await context.new_page();block,chip=await actual(page)
  for lang in ['ko','en','es','fr']:
   await page.get_by_role('button',name=lang,exact=True).click();await chip.scroll_into_view_if_needed();await chip.click()
   dialog=page.get_by_role('dialog');await dialog.wait_for();await page.wait_for_timeout(300)
   box=await dialog.bounding_box();await record('landscape-'+lang,box['y']>=0 and box['y']+box['height']<=394)
   await page.keyboard.press('Escape');await dialog.wait_for(state='detached')
  await page.get_by_role('button',name='ko',exact=True).click()
  await page.get_by_role('button',name='다크로',exact=True).click()
  await chip.scroll_into_view_if_needed();await chip.click();dialog=page.get_by_role('dialog');await dialog.wait_for();await page.wait_for_timeout(300)
  await page.screenshot(path=str(OUTPUT/'mobile-dark.png'))
  await swipe(page,80);await dialog.wait_for(state='detached');await record('normal-motion-exit',True)
  await context.close();await browser.close()
 (OUTPUT/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
 if not all(r['pass'] for r in results):raise SystemExit(1)
asyncio.run(main())
