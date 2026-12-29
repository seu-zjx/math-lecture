import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {createPlayer} from '../public/player.js'

function harness(){
  const changes=[],starts=[],events=[],pending=[]
  const player=createPlayer({
    onState:s=>changes.push(s),
    onStart:item=>starts.push(item.text),
    async *sources(item,signal,preparing){
      const name=item.text
      preparing('准备 '+name)
      if(item.slow)await new Promise(resolve=>pending.push({release:resolve}))
      if(item.broken)yield {label:'云端',play:()=>Promise.reject(Error('未收到语音'))}
      if(item.unavailable)return
      yield {
        label:'系统',
        pause:()=>events.push('pause'),
        resume:()=>events.push('resume'),
        play(signal,started){
          return new Promise((finish,fail)=>{
            events.push('play '+name)
            pending.push({started,finish,fail,signal})
            if(!item.delayStart)started()
          })
        }
      }
    }
  })
  return {player,changes,starts,events,pending}
}

test('学生回答前不翻步；重听本句不跳过提问点',async()=>{
  const {player,pending,starts}=harness()
  player.start([{text:'问',waitForTeacher:true},{text:'答'}])
  await tick()
  assert.equal(player.state,'playing')
  player.resume();pending[0].finish();await tick()
  assert.equal(player.state,'waiting')
  assert.deepEqual(starts,['问'])
  player.replay();await tick()
  pending[1].finish();await tick()
  assert.equal(player.state,'waiting')
  player.resume();player.resume();await tick()
  assert.deepEqual(starts,['问','问','答'])
  pending[2].finish();await tick()
  assert.equal(player.state,'ended')
})
test('每次停止、换题和重听都废弃仍在准备或尚未回调的旧语音',async()=>{
  for(let i=0;i<5;i++){
    const {player,pending,starts,events}=harness()
    player.start([{text:'晚到',slow:true}]);await tick()
    player.stop();pending[0].release();await tick()
    assert.deepEqual(events,[])
    player.start([{text:'旧',delayStart:true},{text:'跳页'}]);await tick()
    player.start([{text:'新'}]);await tick()
    assert.equal(pending[1].signal.aborted,true)
    pending[1].started();pending[1].finish();await tick()
    assert.deepEqual(starts,['新'])
    player.replay();await tick()
    pending[2].finish();await tick()
    assert.equal(player.state,'playing')
    player.stop();pending[3].fail(Error('过期'));await tick()
    assert.equal(player.state,'idle')
  }
})
test('变式与原题不共享播放任务；恢复提问后必须手动继续',async()=>{
  const {player,pending,starts}=harness()
  player.start([{text:'原题问',waitForTeacher:true},{text:'原题答'}])
  await tick();pending[0].finish();await tick()
  const restore=player.park()
  assert.equal(player.state,'idle')
  assert.ok(pending[0].signal.aborted)
  player.replay();await tick()
  assert.deepEqual(starts,['原题问'])
  player.start([{text:'变式答',delayStart:true}]);await tick()
  restore();pending[1].started();pending[1].finish();await tick()
  assert.ok(pending[1].signal.aborted)
  assert.equal(player.state,'waiting')
  assert.deepEqual(starts,['原题问'])
  player.resume();await tick()
  assert.deepEqual(starts,['原题问','原题答'])
  player.stop()
})
test('切换变式取消准备中或正在播放的音频，恢复后从当前句重听而不跳句',async()=>{
  for(const slow of [true,false]){
    const {player,pending,starts}=harness()
    player.start([{text:'甲'},{text:'乙',slow},{text:'丙'}])
    await tick();pending[0].finish();await tick()
    const restore=player.park()
    if(slow)pending[1].release();else pending[1].finish()
    await tick();restore();await tick()
    assert.equal(player.state,'paused')
    assert.deepEqual(starts,slow?['甲']:['甲','乙'])
    player.resume();await tick()
    if(slow){pending[2].release();await tick()}
    assert.equal(starts.at(-1),'乙')
    assert.equal(player.state,'playing')
    player.stop()
  }
})
test('准备时暂停不得出声，播放中暂停不得提前推进',async()=>{
  const {player,pending,starts,events}=harness()
  player.start([{text:'甲',slow:true},{text:'乙'}]);await tick()
  player.pause();pending[0].release();await tick()
  assert.deepEqual(starts,[])
  player.resume();await tick()
  player.pause();player.resume();player.pause()
  assert.deepEqual(events,['play 甲','pause','resume','pause'])
  pending[1].finish();await tick()
  assert.equal(player.state,'paused');assert.deepEqual(starts,['甲'])
  player.resume();await tick()
  assert.deepEqual(starts,['甲','乙'])
  player.stop()
})
test('媒体已加载、播放事件尚未到达时暂停，图形也等待继续',async()=>{
  const {player,pending,starts}=harness()
  player.start([{text:'辅助线',delayStart:true}]);await tick()
  player.pause()
  pending[0].started()
  assert.deepEqual(starts,[])
  assert.equal(player.state,'paused')
  player.resume()
  assert.deepEqual(starts,['辅助线'])
  pending[0].started()
  assert.equal(starts.length,1)
  player.stop()
})
test('只在出声前降级；已开始的语音出错/缺失/未确认的讲稿不能自动推进',async()=>{
  const {player,starts,changes,pending}=harness()
  player.start([{text:'讲解',broken:true},{text:'不该翻页'}]);await tick()
  assert.equal(changes.at(-1).source,'系统')
  pending[0].fail(Error('断音'));await tick()
  assert.equal(changes.at(-1).message,'断音')
  for(const item of [{warning:'含歧义'},{needsReview:true},{unavailable:true}]){
    player.start([item]);await tick()
    assert.equal(player.state,'failed')
  }
  assert.deepEqual(starts,['讲解'])
})
