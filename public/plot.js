const style = `
.ml-plot {display:flex;flex-direction:column;height:100%;width:100%;min-height:238px;min-width:0;box-sizing:border-box;color:#2b3653;font:13px/1.4 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;container-type:inline-size}
.ml-plot * {box-sizing:border-box}
.ml-plot .mp-head {display:flex;align-items:center;gap:9px;padding:9px 14px 4px;min-height:42px;flex-wrap:wrap}
.ml-plot .mp-eq {color:#483bc5;font:italic 19px/1.2 "Times New Roman",serif;overflow-wrap:anywhere}
.ml-plot .mp-eq sup {font-size:70%;line-height:0}
.ml-plot .mp-view {display:block;width:100%;flex:1;min-height:0;overflow:hidden;touch-action:pan-y}
.ml-plot .mp-knobs {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;background:rgba(248,249,253,.94);border-top:1px solid #e6e9f3;padding:7px 17px 8px}
.ml-plot .mp-knobs label {display:flex;flex-direction:column;gap:3px;cursor:pointer;min-width:0;font-size:13px;font-variant-numeric:tabular-nums}
.ml-plot .mp-val {display:flex;align-items:center;justify-content:space-between;color:#443ab8;font-weight:600;line-height:20px;overflow-wrap:anywhere}
.ml-plot .mp-val i {font:italic 18px "Times New Roman",serif;color:#272e49}
.ml-plot .mp-focus {background:#ffe7b1;border-radius:6px;box-shadow:0 0 0 4px #ffe7b1}
.ml-plot input[type=range] {margin:0;width:100%;min-width:0;height:20px;padding:0;accent-color:#5145cd;cursor:grab;background:transparent;appearance:none;border:none;box-shadow:none;border-radius:0}
.ml-plot input[type=range]:active{cursor:grabbing}
.ml-plot input[type=range]::-webkit-slider-runnable-track {height:4px;border-radius:2px;background:linear-gradient(to right,#6a5fdc var(--pct),#dadfec var(--pct))}
.ml-plot input[type=range]::-webkit-slider-thumb {appearance:none;margin-top:-5px;border:2px solid #fff;background:#5145cd;width:14px;height:14px;border-radius:50%;box-shadow:0 1px 4px #4438a060,0 0 0 1px #5145cd44}
.ml-plot input[type=range]::-moz-range-track {height:4px;background:#dadfec;border-radius:2px}
.ml-plot input[type=range]::-moz-range-progress {height:4px;background:#6a5fdc}
.ml-plot input[type=range]::-moz-range-thumb {width:12px;height:12px;border-radius:50%;border:2px solid #fff;background:#5145cd}
@container (max-width:390px){.ml-plot .mp-head{gap:5px;padding:6px 8px 3px}.ml-plot .mp-eq{font-size:16px}.ml-plot .mp-knobs{padding:6px 10px;gap:14px}}
`

function number(n, precision = 4) {
  if (!n) return '0'
  const normal = Math.abs(n) >= .001 && Math.abs(n) < 1e5
  const str = normal ? String(+n.toFixed(precision)) : n.toExponential(2).replace('e+', 'e')
  return str.replace(/-/g, '−')
}

function coordinate(x,y){
  const rounded=[x,y].some(n=>Math.abs(Number(number(n).replace(/−/g,'-'))-n)>1e-12*Math.max(1,Math.abs(n)))
  return (rounded?'≈ ':'')+'('+number(x)+', '+number(y)+')'
}

function equation([a,b,c]) {
  let s = ''
  for (const [value, term] of [[a, 'x<sup>2</sup>'], [b, 'x'], [c, '']]) {
    if (value === 0) continue
    const sign = value < 0 ? '−' : s ? '+' : ''
    const coefficient = term && Math.abs(value) === 1 ? '' : number(Math.abs(value), 8)
    s += (s ? ' ' + sign + ' ' : sign) + coefficient + term
  }
  return 'y = ' + (s || '0')
}

function analyze([a,b,c]) {
  if (!a) return {x:0, y:c, roots:b ? [-c/b] : []}
  const x = -b/(2*a)
  let d = b*b-4*a*c
  if (Math.abs(d) <= 8 * Number.EPSILON * (b*b+Math.abs(4*a*c))) d=0
  const y = -d/(4*a)
  if (d <= 0) return {x,y,roots:d ? [] : [x]}
  // The stable quadratic formula keeps the root close to zero accurate.
  const q = -.5*(b+(b<0?-1:1)*Math.sqrt(d))
  return {x,y,roots:[q/a,c/q].sort((v,w)=>v-w)}
}

function windowFor([a,b,c], width, height) {
  const {x,y,roots} = analyze([a,b,c])
  const aspect = Math.max(.6,Math.min(3,width/height))
  let xmin = Math.min(0,x,...roots), xmax = Math.max(0,x,...roots)
  let ymin = Math.min(0,y,c), ymax = Math.max(0,y,c)
  if (a) {
    const radius = Math.sqrt(Math.max(ymax-ymin,Math.abs(a)*2)/Math.abs(a))
    xmin = Math.min(xmin,x-radius*1.07)
    xmax = Math.max(xmax,x+radius*1.07)
    const extent = y+a*(radius*1.18)**2
    ymin = Math.min(ymin,extent)
    ymax = Math.max(ymax,extent)
  } else {
    const dx = Math.max(2.5,(xmax-xmin)*.35)
    xmin-=dx
    xmax+=dx
    if (b) {
      ymin = Math.min(ymin,b*xmin+c,b*xmax+c)
      ymax = Math.max(ymax,b*xmin+c,b*xmax+c)
    }
  }
  // Keep similar units for typical classroom graphs. For extreme coefficients
  // independent scales preserve visible roots and turning points.
  let spanX=xmax-xmin, spanY=ymax-ymin
  if(!spanY) spanY=spanX/aspect
  const ratio=spanX/spanY
  if (ratio/aspect>.45 && ratio/aspect<2.2) {
    spanX=Math.max(spanX,spanY*aspect)
    spanY=spanX/aspect
  }
  return {x0:(xmin+xmax)/2-spanX*.65,x1:(xmin+xmax)/2+spanX*.65,
    y0:(ymin+ymax)/2-spanY*.72,y1:(ymin+ymax)/2+spanY*.72}
}

function interval(value) {
  const p=10**Math.floor(Math.log10(value))
  return [1,2,5,10].find(i=>i*p>=value)*p
}

function renderGraph(svg, params, stage, viewport, hideCurve) {
  const {width:w,height:h}=svg.getBoundingClientRect()
  if(w<90 || h<70) return
  const [a,b,c]=params
  const {x,y,roots}=analyze(params)
  // Keep the original grid while teachers vary coefficients. Reframe only if
  // a root, intercept or vertex would leave the visible teaching area.
  const {x0,x1,y0,y1}=viewport
  const sx=w/(x1-x0),sy=h/(y1-y0)
  const X=t=>(t-x0)*sx,Y=t=>(y1-t)*sy
  const ox=X(0),oy=Y(0)
  const dx=interval((w<360?44:54)/sx),dy=interval(37/sy)
  const grid=[],ticks=[],axes=[],dots=[],badges=[],taken=[]
  const axis='#59677e',purple='#5145cd',orange='#cf5b0d',green='#007f72'
  function line(x1,y1,x2,y2,color,wd=1,extra=''){
    return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+color+'" stroke-width="'+wd+'" '+extra+' />'
  }
  function label(cx,cy,content,color,sz=12,more='') {
    return '<text x="'+cx+'" y="'+cy+'" fill="'+color+'" font-size="'+sz+'" text-anchor="middle" dominant-baseline="central" '+more+'>'+content+'</text>'
  }
  function box(cx,cy,rx,ry) {return {cx,cy,rx,ry}}
  function available(p) {
    return p.cx-p.rx>=1 && p.cx+p.rx<w-1 && p.cy-p.ry>=1 && p.cy+p.ry<h-1 &&
      taken.every(q=>Math.abs(p.cx-q.cx)>p.rx+q.rx+2 || Math.abs(p.cy-q.cy)>p.ry+q.ry+2)
  }
  function pin(px,py,color,title){
    if(!title) return
    const rx=8+[...title].reduce((n,ch)=>n+(ch.charCodeAt(0)>255?6.4:3.9),0)
    if(rx*2+4>w) return
    const choices=[]
    for(const [u,v] of [[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1],[1,0],[-1,0],[0,-2],[0,2]]){
      const cx=Math.max(rx+3,Math.min(w-rx-3,px+u*(rx+10)))
      const cy=Math.max(15,Math.min(h-15,py+v*24))
      const rect=box(cx,cy,rx,12)
      if(!available(rect)) continue
      const crossings=[-1,-.5,0,.5,1].filter(p=>{
        const t=x0+(cx+p*rx)/sx
        return Math.abs(Y((a*t+b)*t+c)-cy)<15
      }).length
      choices.push({rect,cost:crossings*65+Math.hypot(px-cx,py-cy)*.25+(Math.abs(cy-oy)<12?25:0)+(Math.abs(cx-ox)<rx?14:0)})
    }
    if(!choices.length) return
    const rect=choices.sort((u,v)=>u.cost-v.cost)[0].rect
    taken.push(rect)
    const {cx,cy}=rect
    if(color!==axis)badges.push(line(px,py,cx,cy,color,1,'opacity=".65"'))
    badges.push('<rect x="'+(cx-rx)+'" y="'+(cy-12)+'" width="'+rx*2+'" height="24" rx="6" fill="#fff" stroke="'+color+'" stroke-opacity=".4"/>')
    badges.push(label(cx,cy,title,color,12,'font-weight="600"'))
  }
  axes.push(line(3,oy,w-6,oy,axis,1.35),line(ox,h-3,ox,6,axis,1.35))
  axes.push('<path fill="'+axis+'" d="M'+(w-3)+' '+oy+'l-9 -4v8z M'+ox+' 2l-4 9h8z"/>')
  const axisText='font-family="Georgia,serif" font-style="italic"'
  const xx=w-11,xy=oy<24?oy+15:oy-15,yx=ox>w-30?ox-14:ox+15,yy=12
  axes.push(label(xx,xy,'x',axis,16,axisText),label(yx,yy,'y',axis,16,axisText))
  taken.push(box(xx,xy,8,9),box(yx,yy,8,9),box(w-6,oy,8,5),box(ox,6,5,6))
  const points=[]
  if(stage!=='curve'){
    if(a) axes.push(line(X(x),3,X(x),h-2,'#e88d30',1.4,'stroke-dasharray="5 5"'))
    const same=stage==='roots'&&roots.length===1&&(a!==0||c===0)
    if(!same&&stage!=='axis') points.push([X(x),Y(y),orange,(a?'顶点 ':'纵轴交点 ')+coordinate(x,y)])
    if(stage==='roots'){
      if(!roots.length)pin(w/2,0,axis,a?'无实根':c?'无零点':'任意实数都是零点')
      for(const z of roots)points.push([X(z),oy,green,(same&&a?'切点 ':'')+coordinate(z,0)])
    }
  }
  for(const [px,py,color] of points){
    taken.push(box(px,py,7,7))
    dots.push('<circle cx="'+px+'" cy="'+py+'" r="9" fill="'+color+'" opacity=".13"/><circle cx="'+px+'" cy="'+py+'" r="5.4" fill="'+color+'" stroke="white" stroke-width="2"/>')
  }
  for(const point of points)pin(...point)
  const tick=(px,py,str)=>{
    const rect=box(px,py,str.length*3.7,7)
    if(available(rect)){
      taken.push(rect);ticks.push(label(px,py,str,'#64728c',11.5))
    }
  }
  const iy=oy>h-21?oy-14:oy+14,ix=ox<26?ox+14:ox-14
  tick(ix,iy,'0')
  for(let i=Math.ceil(x0/dx);i<=x1/dx;i++){
    if(!i) continue
    const px=X(i*dx)
    grid.push(line(px,0,px,h,'#e4e9f2'));axes.push(line(px,oy-3,px,oy+3,axis))
    tick(px,iy,number(i*dx,7))
  }
  for(let i=Math.ceil(y0/dy);i<=y1/dy;i++){
    if(!i) continue
    const py=Y(i*dy),s=number(i*dy,7)
    grid.push(line(0,py,w,py,'#e4e9f2'));axes.push(line(ox-3,py,ox+3,py,axis))
    tick(ox+(ox<32?1:-1)*(8+3.6*s.length),py,s)
  }
  // Quadratic Bézier is the exact graph, including between grid points.
  const start=Y((a*x0+b)*x0+c),end=Y((a*x1+b)*x1+c)
  const control=start-sy*(2*a*x0+b)*(x1-x0)/2
  const path='M0 '+start+' Q'+(w/2)+' '+control+' '+w+' '+end
  svg.setAttribute('viewBox','0 0 '+w+' '+h)
  svg.innerHTML=grid.join('')+axes.join('')+ticks.join('')+
    (hideCurve?'':'<path d="'+path+'" fill="none" stroke="'+purple+'" stroke-width="2.8" stroke-linecap="round"/>')+
    badges.join('')+dots.join('')
}

export function mountPlot(el,visual,step=0,onChange){
  const original=['a','b','c'].map(k=>Number(visual[k]) || 0)
  let params=original.slice(),exact=null
  const defaultStage=n=>n>=2?'roots':n>=1?'vertex':'curve'
  let stage=defaultStage(step),cue=''
  const root=document.createElement('div')
  root.className='ml-plot'
  root.innerHTML='<style>'+style+'</style>'+
    (onChange?'':'<div class="mp-head"><span class="mp-eq">'+equation(params)+'</span></div>')+
    '<svg class="mp-view" role="img"></svg><div class="mp-knobs" hidden></div>'
  const svg=root.querySelector('.mp-view')
  const knobs=root.querySelector('.mp-knobs')
  const indices=onChange?(original[0]?[0,1,2]:[1,2]):[]
  knobs.hidden=!onChange
  if(onChange)knobs.style.gridTemplateColumns='repeat('+indices.length+',minmax(0,1fr))'
  const ranges=indices.map(i=>{
    const v=original[i],name=original[0]?'abc'[i]:i===1?'k':'b'
    const span=Math.min(10000,Math.max(i?6:3,Math.ceil(Math.abs(v)*1.5)))
    const label=document.createElement('label')
    label.innerHTML='<span class="mp-val"><i>'+name+'</i><output></output></span><input type="range" aria-label="系数 '+name+'">'
    knobs.append(label)
    const input=label.querySelector('input')
    // This is a controlled input. The host commits a whole solved lesson
    // synchronously or rejects the change. Never remount during a drag.
    input.step='any' // keep exact originals such as 1/3 between slider ticks
    const tick=()=>+input.max<=10?.1:10**Math.max(0,Math.floor(Math.log10(+input.max/30)))
    function change(raw){
      const delta=tick()
      const next=Math.round(raw/delta)*delta
      const target=Math.abs(raw-v)<delta*.5?null:+next.toPrecision(12)
      if(!onChange(i,target))input.value=params[i]
    }
    input.addEventListener('input',()=>change(+input.value))
    input.addEventListener('keydown',e=>{
      const sign={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key]
      if(!sign)return
      e.preventDefault()
      const delta=tick()
      let next=Math.round(params[i]/delta)+sign
      // Keyboard users must be able to cross zero without changing degree.
      if(!next&&i===indices[0])next=sign
      change(Math.min(+input.max,Math.max(+input.min,next*delta)))
    })
    return {input,value:label.querySelector('output'),i,span}
  })
  function update(){
    const focus=cue==='show_coefficient'
    ranges[0]?.value.parentElement.classList.toggle('mp-focus',focus)
    ranges.forEach(({input,value,i,span})=>{
      // Grow for an edited out-of-range value, but never shrink mid-drag.
      const limit=Math.min(10000,Math.max(span,Math.ceil(Math.abs(params[i])),Number(input.max)))
      input.min=-limit
      input.max=limit
      input.value=params[i]
      input.style.setProperty('--pct',(1+params[i]/input.max)*50+'%')
      value.textContent=exact?.[i]??number(params[i],8)
      input.setAttribute('aria-valuetext',value.textContent)
    })
    svg.setAttribute('aria-label',equation(params).replace('<sup>2</sup>',' 的平方')+' 的函数图像')
    const {width,height}=svg.getBoundingClientRect()
    if (width<90 || height<70) return
    let viewport=windowFor(original,width,height)
    const {x,y,roots}=analyze(params)
    const {x0,x1,y0,y1}=viewport
    const mx=(x1-x0)*.07,my=(y1-y0)*.09
    if([x,...roots].some(z=>z<x0+mx||z>x1-mx) || [y,params[2]].some(z=>z<y0+my||z>y1-my)){
      viewport=windowFor(params,width,height)
    }
    renderGraph(svg,params,stage,viewport,focus||cue==='hide_curve')
  }
  el.replaceChildren(root)
  const ro=new ResizeObserver(update)
  ro.observe(svg)
  update()
  return {
    destroy(){ro.disconnect();root.remove()},
    setConditions(visual,values){params=[visual.a,visual.b,visual.c];exact=values},
    setStep(n,action='',markers=defaultStage(n)){stage=markers;cue=action;update()}
  }
}
