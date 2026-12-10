/* 生态岛行动 — 本地交互设计原型。所有生态数值均为演示，不是正式科学模型。 */
'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TOOLS = Object.freeze({grass:{name:'补种草地',cost:2,icon:'leaf'},water:{name:'设置水源',cost:3,icon:'water'},deer:{name:'增放鹿群',cost:2,icon:'deer'},wolf:{name:'引入狼群',cost:3,icon:'wolf'}});
const SLOTS = [{id:'west',name:'西侧草地',x:565,y:492},{id:'north',name:'林间空地',x:773,y:389},{id:'center',name:'中央草地',x:801,y:528},{id:'east',name:'东侧草地',x:1025,y:487},{id:'south',name:'南侧缓坡',x:908,y:625},{id:'shore',name:'溪边空地',x:1090,y:595}];
const STORE_KEY = 'eco-island-prototype-v1';
const initialState = () => ({version:1,phase:'brief',team:'第1小队',grade:'primary',scenario:'drought',round:0,speed:1,actions:[],prediction:'',reason:'',notes:[],evidence:'',explanation:'',rotation:0,sound:false,reviewSource:'baseline',reviewRound:24});
let state = initialState();
let playing = false, timer = null, selectedTool = null, toastTimer = null, activeTab = 'notes', activeMetric = 'grass', recordContext = null, returnFocus = null, audioContext = null;
let baseline = [], experiment = [];
const budgetLeft = actions => 6 - actions.reduce((sum, action) => sum + TOOLS[action.tool].cost, 0);
const weatherAt = (scenario, round) => scenario === 'drought' ? (round >= 7 && round <= 17 ? '旱季' : round >= 18 && round <= 21 ? '阵雨' : '晴朗') : (round >= 10 && round <= 14 ? '阵雨' : '晴朗');

// MODEL-BEGIN: 演示模型；正式版通过 EcoIslandPrototype.installAdapter 接入。
function simulate(scenario, actions = []) {
  let grass = scenario === 'deer' ? 88 : 76, deer = scenario === 'deer' ? 32 : 18, wolf = scenario === 'deer' ? 3 : 4;
  const additions = {grass:0,water:0,deer:0,wolf:0};
  actions.forEach(a => additions[a.tool]++);
  grass = Math.min(100, grass + additions.grass * 13); deer += additions.deer * 6; wolf += additions.wolf * 2;
  const frames = [];
  for (let round = 0; round <= 24; round++) {
    const weather = weatherAt(scenario, round);
    frames.push({round,grass:Math.round(grass),deer:Math.max(0,Math.round(deer)),wolf:Math.max(0,Math.round(wolf)),weather});
    const dry = weatherAt(scenario,round + 1) === '旱季';
    const rain = weatherAt(scenario,round + 1) === '阵雨';
    const sharedVariation = Math.sin((round + 1) * 2.37 + 62) * .35;
    grass = Math.max(2,Math.min(100,grass + (dry ? .7 : rain ? 5.3 : 3.2) + additions.water * (dry ? 2.0 : .5) + additions.grass * .25 - deer * .165 + sharedVariation));
    deer = Math.max(0,deer + deer * ((grass - 43) / 660) - wolf * .13 + sharedVariation * .2);
    wolf = Math.max(0,wolf + wolf * ((deer - 17) / 230));
  }
  return frames;
}
// MODEL-END

let adapter = null;
function recalculate() {
  const run=actions=>adapter?.simulate?adapter.simulate({scenario:state.scenario,actions:structuredClone(actions),seed:62,rounds:24}):simulate(state.scenario,actions);
  baseline = run([]);
  experiment = run(state.actions);
}
function currentSource() { return returnFromReview ? returnFromReview.source : state.phase === 'result' ? state.reviewSource : state.phase === 'experiment' ? 'experiment' : 'baseline'; }
function currentFrame() {
  if(returnFromReview)return (returnFromReview.source==='baseline'?baseline:experiment)[returnFromReview.reviewRound];
  const round = state.phase === 'result' ? state.reviewRound : state.phase === 'plan' ? 0 : state.round;
  const source = state.phase === 'plan' ? baseline : currentSource() === 'experiment' ? experiment : baseline;
  return source[Math.max(0,Math.min(24,round))];
}
function emit(type,detail = {}) { window.dispatchEvent(new CustomEvent(`eco-island:${type}`,{detail})); }
function showToast(message) { clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4200); }
function pause() { playing=false;clearTimeout(timer);timer=null;updatePlayback(); }
function updatePlayback() { $('#play-pause').innerHTML=icon(playing?'pause':'play');$('#play-pause').setAttribute('aria-label',playing?'暂停模拟':'播放模拟'); }
function play() {
  if (!['observe','experiment'].includes(state.phase) || state.round >= 24) return;
  playing=true;updatePlayback();
  const tick=()=>{if(!playing)return;advanceRound();if(playing)timer=setTimeout(tick,1300/state.speed);};
  timer=setTimeout(tick,1300/state.speed);
}
function advanceRound() {
  if (!['observe','experiment'].includes(state.phase) || state.round >= 24) return;
  state.round++; render(); emit('round',{source:currentSource(),frame:currentFrame()});
  if (state.round===24) {pause();soundCue();showToast(state.phase==='observe'?'原岛观察结束。现在可以预测并布置方案。':'两次观察都已完成。打开手册，寻找支持解释的证据。');}
}
function openDialog(id) { pause();returnFocus=document.activeElement;const dialog=$(`#${id}`);if(!dialog.open)dialog.showModal(); }
function closeDialog(id) { $(`#${id}`).close();if(returnFocus?.isConnected)returnFocus.focus(); }
function soundCue() { if(!state.sound)return;try{audioContext ||= new (window.AudioContext||window.webkitAudioContext)();audioContext.resume();const osc=audioContext.createOscillator(),gain=audioContext.createGain();osc.type='sine';osc.frequency.setValueAtTime(620,audioContext.currentTime);osc.frequency.exponentialRampToValueAtTime(920,audioContext.currentTime+.13);gain.gain.setValueAtTime(.035,audioContext.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+.25);osc.connect(gain);gain.connect(audioContext.destination);osc.start();osc.stop(audioContext.currentTime+.26);}catch{showToast('当前浏览器无法播放提示音。');} }

function buildWorld() {
  const world=$('#island-world');
  world.innerHTML=`<defs>
    <linearGradient id="sea-fill" x1="0" y1="0" x2=".65" y2="1"><stop stop-color="var(--sea-light)"/><stop offset="1" stop-color="var(--sea)"/></linearGradient>
    <linearGradient id="shallow-water" x1="0" y1="0" x2="0" y2="1"><stop stop-color="oklch(89% .08 162)"/><stop offset="1" stop-color="oklch(80% .105 176)"/></linearGradient>
    <symbol id="world-tree" viewBox="-30 -86 65 100"><ellipse class="world-shadow" cx="17" cy="5" rx="30" ry="9" transform="rotate(18 17 5)"/><path d="M-3-27 4-27 5 5-3 7Z" fill="var(--bark)"/><path d="M0-85-27-46-23-20 0-8 28-23 25-52Z" fill="var(--tree)"/><path d="M0-85-27-46 0-37 25-52Z" fill="var(--tree-light)"/><path d="M0-37 0-8 28-23 25-52Z" fill="var(--tree-dark)"/><path d="M0-85 0-37 25-52Z" fill="oklch(60% .145 142)"/></symbol>
    <symbol id="world-pine" viewBox="-30 -100 65 115"><ellipse class="world-shadow" cx="16" cy="5" rx="28" ry="8"/><path d="M-3-24H4V6H-3Z" fill="var(--bark)"/><path d="M0-97-20-60-12-60-29-24 0-11 29-24 13-60 20-60Z" fill="var(--tree)"/><path d="M0-97-20-60 0-52 0-11-29-24-12-60Z" fill="var(--tree-light)"/><path d="M0-97V-11L29-24 13-60 20-60Z" fill="var(--tree-dark)"/></symbol>
    <symbol id="world-rock" viewBox="-25 -35 65 55"><ellipse class="world-shadow" cx="12" cy="7" rx="29" ry="9"/><path d="M-22-7-13-27 7-34 26-14 27 4 2 13-23 5Z" fill="var(--stone)"/><path d="m-22-7 22-5 7-22-20 7Z" fill="var(--stone-light)"/><path d="m0-12 26-2 1 18-25 9Z" fill="var(--stone-dark)"/><path d="m0-12 7-22 19 20Z" fill="oklch(75% .022 110)"/></symbol>
    <symbol id="world-deer" viewBox="-35 -57 75 77"><ellipse class="world-shadow" cx="9" cy="10" rx="28" ry="7"/><path d="M-19-9-17 10-13 11-10-8M5-8 8 11 12 10 13-12" fill="oklch(43% .06 66)"/><path d="M-24-22-17-5 10-7 19-23-5-30Z" fill="oklch(67% .09 65)"/><path d="m-24-22 19-8 24 7-16 6Z" fill="oklch(77% .095 74)"/><path d="m-17-5 27-2 9-16-16 6Z" fill="oklch(57% .082 60)"/><path d="m10-18 4-22 12-6 6 10-9 9-5 15Z" fill="oklch(73% .095 70)"/><path d="m23-33 9-3-4 7-5 2Z" fill="oklch(87% .05 84)"/><path d="m17-41-8-6 2 7 6 3m10-8 7-6-1 8-6 2" fill="oklch(61% .07 62)"/><path d="m18-44-2-10-6-3m6 3 3-6m5 15 2-11 6-3m-6 3-2-6" fill="none" stroke="oklch(42% .06 62)" stroke-width="1.7" stroke-linecap="round"/><circle cx="27" cy="-38" r="1.3" fill="var(--ink)"/><path d="m-22-19-8-4 4 9Z" fill="oklch(91% .025 90)"/></symbol>
    <symbol id="world-wolf" viewBox="-40 -50 85 75"><ellipse class="world-shadow" cx="9" cy="10" rx="32" ry="7"/><path d="m-24-14 4 25 5 1 1-25M9-13 10 12h5l6-27" fill="oklch(43% .025 200)"/><path d="m-25-23 28-5 20 9-11 16-32-5Z" fill="oklch(62% .025 190)"/><path d="m-25-23 28-5 20 9-20 5Z" fill="oklch(76% .023 170)"/><path d="m-25-21-16 7 4 12 15-13Z" fill="oklch(52% .03 190)"/><path d="m14-19 3-16 9-6 11 10 8 7-15 7-11 4Z" fill="oklch(68% .025 180)"/><path d="m18-33-1-14 10 8m2 2 5-10 3 16" fill="oklch(49% .03 185)"/><path d="m27-26 18 2-15 7-9-2Z" fill="oklch(87% .018 150)"/><circle cx="33" cy="-30" r="1.4" fill="var(--ink)"/><path d="m42-26 4 2-4 2Z" fill="var(--ink)"/></symbol>
    <symbol id="world-grass" viewBox="-15 -19 30 30"><path d="M0 5-12-5-3-2-5-17 2-5 10-14 6 1 14-2 4 6Z" fill="oklch(48% .12 145)"/></symbol>
  </defs>
  <rect width="1440" height="900" fill="url(#sea-fill)"/>
  <g class="wave-drift water-line"><path d="m107 256 43 13 25-3m-32 7 23 6M1160 185l30 9 24-3m-3 531 35 11 42-6M346 698l42 12 29-5M63 579l34 10 29-4M964 783l39 8 37-8M1331 448l33 8 30-4M476 184l35 9 24-3"/><path d="m83 372 25 8 20-4m1127 257 30 9M532 796l20 6 30-7m655-491 24 6m-1014 82 26 6" stroke-width="1"/></g>
  <g transform="translate(0 15)">
    <path d="M402 382 458 315 589 278 642 218 808 206 916 256 1075 262 1151 332 1264 372 1289 467 1217 548 1195 641 1058 710 904 744 747 708 624 720 494 650 409 559 371 461Z" fill="oklch(77% .10 173 / .55)"/>
    <path d="M424 394 471 332 597 296 660 238 804 230 917 279 1069 284 1135 349 1238 391 1260 465 1197 543 1173 625 1053 687 905 720 749 686 627 699 514 633 432 550 397 461Z" fill="url(#shallow-water)"/>
    <path d="M436 417 486 351 614 319 669 257 805 249 918 300 1054 305 1129 372 1220 410 1227 478 1165 557 1152 614 1048 667 905 698 753 665 629 676 533 619 459 548 419 470Z" fill="none" stroke="oklch(96% .02 146 / .55)" stroke-width="3"/>
  </g>
  <g id="terrain-layer">
    <path d="m452 450 37-86 134-32 50-59 127-9 120 48 124 9 74 64 89 41 5 53-53 75-22 53-96 61-135 29-150-36-120 14-98-54-76-79Z" fill="var(--sand-shade)"/>
    <path d="m452 425 37-75 134-32 50-59 127-9 120 48 124 9 74 64 89 41 5 47-53 75-22 53-96 61-135 29-150-36-120 14-98-54-76-79Z" fill="var(--sand)"/>
    <path d="m456 438 82 71 23 78-28-18-76-79Z" fill="oklch(81% .078 82)"/><path d="m646 655 120-14 150 36-10 20-150-36-120 14Z" fill="oklch(73% .07 85)"/>
    <g class="grass-surface"><path d="m478 416 44-50 119-25 49-55 101-9 119 47 117 6 70 61 90 38-14 44-58 63-15 44-93 46-108 25-145-29-117 10-83-50-62-79Z" fill="var(--land)"/>
    <path d="m478 416 163-75 40 105-86 72-63-25Z" fill="var(--land-light)"/><path d="m641 341 49-55 101-9-39 115-71 54Z" fill="oklch(75% .135 126)"/><path d="m791 277 119 47 117 6-40 97-126 22-109-57Z" fill="oklch(68% .142 138)"/><path d="m1027 330 70 61 90 38-128 70-72-72Z" fill="oklch(75% .13 127)"/>
    <path d="m681 446 180 3-31 100-122 73-113-104Z" fill="oklch(77% .14 126)"/><path d="m861 449 126-22 72 72-69 81-160-31Z" fill="oklch(72% .14 130)"/><path d="m595 518 113 104-71 10-83-50-22-89Z" fill="var(--land-dark)"/><path d="m830 549 160 31 17 46-108 25-145-29-46 0Z" fill="oklch(67% .145 136)"/><path d="m1059 499 128-70-14 44-58 63-15 44-93 46-17-46Z" fill="oklch(64% .13 138)"/>
    </g>
    <path d="m1018 368-41 41 20 43-33 39 21 40-1 28 30 23 7-19-19-23 5-23-21-27 31-33-21-46 39-36Z" fill="var(--sand)"/>
    <path id="world-stream" d="m1019 372-34 38 23 45-30 37 22 28-5 24 19 22-7 8-19-19 1-28-20-36 32-38-21-43 33-38Z" fill="oklch(68% .10 186)"/>
    <path d="m995 428 8 22-28 41m12 11 9 16-5 26" fill="none" stroke="oklch(90% .05 170)" stroke-width="2"/>
    <path d="m577 552 57-15 89-53 52-71 21-63" fill="none" stroke="oklch(85% .095 97)" stroke-width="12" stroke-linecap="round" opacity=".7"/>
    <path d="m595 559 79-6 48 12" fill="none" stroke="oklch(85% .095 97)" stroke-width="9" stroke-linecap="round" opacity=".55"/>
  </g>
  <g id="ground-details"></g><g id="forest-layer"></g>
  <g id="camp" data-od-id="scene-camp" transform="translate(567 563)">
    <ellipse class="world-shadow" cx="29" cy="21" rx="68" ry="18"/>
    <path d="M-39 14 1-55 57 6 23 35Z" fill="oklch(75% .12 67)"/><path d="M1-55 57 6 23 35-14-18Z" fill="oklch(84% .11 83)"/><path d="M1-55-39 14 23 35Z" fill="oklch(94% .065 92)"/><path d="M-7-26-26 15 13 28Z" fill="oklch(36% .04 73)"/><path d="M-7-26 13 28 1 24Z" fill="oklch(60% .07 72)"/><path d="M-41 16-57 28M2-56 5-63M58 7 71 19" stroke="oklch(52% .055 70)" stroke-width="1.7"/>
    <g transform="translate(57 38)"><ellipse cx="0" cy="0" rx="17" ry="9" fill="var(--sand-shade)"/><path d="m-12-4 23 8m-23 1 24-8" stroke="var(--bark)" stroke-width="4"/><path d="m-8-7-6 2m28 3 1 5M-4 10l7 1m0-19 6 1" stroke="var(--stone-light)" stroke-width="5" stroke-linecap="round"/></g>
    <path d="M-37-28V-75" stroke="var(--bark)" stroke-width="3"/><path d="m-36-75 25 2-8 8-17-1Z" fill="var(--paper)"/>
    <g transform="translate(-26 54)"><rect x="-32" y="-12" width="64" height="24" rx="7" fill="var(--paper)"/><text text-anchor="middle" y="4" class="world-label">小队营地</text></g>
  </g>
  <g id="animal-layer"></g><g id="placement-layer"></g><g id="action-layer"></g>
  <g id="grass-hotspots"><g class="scene-object" role="button" tabindex="0" aria-label="查看中央草地" data-object="grass" data-od-id="scene-grass-center" transform="translate(768 472)"><ellipse class="hit-halo" rx="43" ry="23"/><use href="#world-grass" x="-15" y="-24" width="30" height="30"/><use href="#world-grass" x="10" y="-11" width="20" height="20"/></g><g class="scene-object" role="button" tabindex="0" aria-label="查看溪边水源" data-object="water" data-od-id="scene-stream" transform="translate(1001 467)"><ellipse class="hit-halo" rx="28" ry="25"/></g></g>
  <g class="bird" transform="translate(1100 226)" stroke="var(--paper)" stroke-width="3" fill="none" stroke-linecap="round"><path d="m0 0 8-2 7 6m28-19 7-2 6 4m-104 30 6-2 6 4"/></g>
  <g transform="translate(1197 669)"><use href="#world-rock" width="42" height="36"/><use href="#world-rock" x="32" y="23" width="24" height="22"/></g>
  <g id="weather-layer" aria-hidden="true"></g>`;
  const trees=[[655,336,1],[706,314,1.1],[750,330,.95],[678,364,.83],[744,369,1.16],[801,333,1.04],[847,356,.9],[877,369,1.16],[925,356,.94],[952,389,.95],[1029,374,.96],[1080,408,.88],[1119,435,.9],[1151,463,.77],[1086,469,.88],[635,397,.85],[590,425,.95],[551,437,.77],[537,465,.65],[620,468,.75],[659,444,.6],[1092,553,.8],[1050,585,.76],[1007,614,.74],[925,622,.65],[755,597,.63],[664,595,.58]];
  $('#forest-layer').innerHTML=trees.sort((a,b)=>a[1]-b[1]).map(([x,y,s],i)=>`<use href="#world-${i%4===0?'pine':'tree'}" x="${x-32*s}" y="${y-90*s}" width="${65*s}" height="${100*s}"/>`).join('');
  let details='';
  [[660,298,1.3],[693,285,.9],[718,294,.7],[1047,424,.7],[1074,427,.45],[1124,577,.8],[1136,593,.5],[694,645,.75],[716,647,.4],[485,462,.6]].forEach(([x,y,s])=>details+=`<use href="#world-rock" x="${x-30*s}" y="${y-42*s}" width="${65*s}" height="${55*s}"/>`);
  for(let i=0;i<55;i++){const x=535+((i*137)%590),y=388+((i*71)%214);if(x<590&&y>520||x>1040&&y<410)continue;details+=`<use href="#world-grass" x="${x}" y="${y}" width="${10+i%4*2}" height="${12+i%4*2}" opacity="${.35+i%3*.1}"/>`;}
  [[806,463],[850,561],[928,471],[738,575],[1081,495],[653,425],[847,405]].forEach(([x,y])=>details+=`<g fill="var(--sunlit)"><circle cx="${x}" cy="${y}" r="2"/><circle cx="${x+7}" cy="${y+4}" r="2"/><circle cx="${x-5}" cy="${y+6}" r="1.7"/></g>`);
  $('#ground-details').innerHTML=details;
}

function renderWorld() {
  const frame=currentFrame();
  if(adapter){adapter.render({frame,source:currentSource(),phase:state.phase,actions:structuredClone(state.actions),selectedTool});return;}
  const world=$('#island-world');world.classList.toggle('dry-world',frame.weather==='旱季');world.classList.toggle('placing',!!selectedTool);
  const deerPositions=[[738,523],[802,568],[865,492],[930,553],[730,417],[887,600],[1042,536],[656,498],[1080,515],[811,447],[875,427],[695,556]];
  const wolfPositions=[[890,386],[960,430],[1080,447],[930,473],[857,400],[1048,469]];
  const deerCount=frame.deer===0?0:Math.min(12,Math.max(1,Math.ceil(frame.deer/3)));
  const wolfCount=frame.wolf===0?0:Math.min(6,Math.max(1,Math.ceil(frame.wolf/2)));
  const animals=[];
  for(const [type,count,positions] of [['deer',deerCount,deerPositions],['wolf',wolfCount,wolfPositions]]){
    for(let i=0;i<count;i++){
      const [baseX,baseY]=positions[i];const x=baseX+Math.sin(frame.round*.31+i*2)*11,y=baseY+Math.cos(frame.round*.25+i)*6;
      const s=type==='deer'?.77:.7;animals.push({y,html:`<g class="scene-object" role="button" tabindex="0" aria-label="查看${type==='deer'?'鹿':'狼'} ${i+1}" data-object="${type}" data-od-id="scene-${type}-${i+1}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><ellipse class="hit-halo" cy="-8" rx="30" ry="28"/><g class="animal-motion" style="animation-delay:-${i*.7}s"><use href="#world-${type}" x="${-35*s}" y="${-57*s}" width="${(type==='deer'?75:85)*s}" height="${77*s}"/></g></g>`});
    }
  }
  $('#animal-layer').innerHTML=animals.sort((a,b)=>a.y-b.y).map(a=>a.html).join('');
  $('.grass-surface').style.opacity=String(.58+frame.grass/240);
  $('#placement-layer').innerHTML=state.phase==='plan'&&selectedTool?SLOTS.filter(slot=>!state.actions.some(a=>a.slot===slot.id)).map(slot=>`<g class="placement-slot" role="button" tabindex="0" aria-label="在${slot.name}${TOOLS[selectedTool].name}" data-slot="${slot.id}" data-od-id="placement-${slot.id}" transform="translate(${slot.x} ${slot.y})"><ellipse rx="33" ry="19"/><text y="5">+</text></g>`).join(''):'';
  const showActions=returnFromReview?returnFromReview.source==='experiment':['plan','experiment'].includes(state.phase)||state.phase==='result'&&state.reviewSource==='experiment';
  $('#action-layer').innerHTML=showActions?state.actions.map((a,i)=>{const s=SLOTS.find(s=>s.id===a.slot);return `<g transform="translate(${s.x} ${s.y})" data-od-id="placed-action-${i+1}">${a.tool==='water'?'<ellipse rx="29" ry="15" fill="var(--sand)"/><ellipse rx="23" ry="10" fill="var(--sea)"/><path d="m-13 0 9 3 10-2" class="water-line"/>':a.tool==='grass'?'<use href="#world-grass" x="-22" y="-28" width="28" height="32"/><use href="#world-grass" x="0" y="-18" width="23" height="24"/>':`<use href="#world-${a.tool}" x="-25" y="-40" width="54" height="54"/>`}<rect class="placed-badge" x="-17" y="16" width="34" height="21" rx="8"/><text class="world-label" text-anchor="middle" y="31">${i+1}</text></g>`;}).join(''):'';
  $('#weather-layer').innerHTML=frame.weather==='阵雨'?Array.from({length:35},(_,i)=>`<path class="rain-mark" style="animation-delay:-${i*.11}s" d="m${535+i*19} ${310+(i*47)%270}-5 12"/>`).join(''):'';
  world.setAttribute('aria-label',`生态岛，第${frame.round}轮，${frame.weather}，草地覆盖${frame.grass}%，鹿${frame.deer}只，狼${frame.wolf}只。场景动物为数量示意。`);
}

function render() {
  const frame=currentFrame(),phase=returnFromReview?'result':state.phase;
  $('#team-label').textContent=state.team;$('#level-label').textContent=state.scenario==='drought'?'旱季挑战':'鹿群过多';
  $('#grass-value').innerHTML=`${frame.grass}<small>%</small>`;$('#deer-value').innerHTML=`${frame.deer}<small>只</small>`;$('#wolf-value').innerHTML=`${frame.wolf}<small>只</small>`;
  $('#round-value').textContent=String(frame.round).padStart(2,'0');$('#weather-value').innerHTML=icon(frame.weather==='阵雨'?'water':'sun')+frame.weather;
  $('#brief').hidden=phase!=='brief';$('#task-panel').hidden=phase==='brief';$('#bottom-hud').hidden=phase==='brief';$('#prototype-label').hidden=phase!=='brief';$('#world-caption').hidden=phase!=='brief';
  const copy={observe:['01','观察原岛','先看看，岛上会发生什么。','播放 24 轮，点击草地或动物。留意它们的变化与食物关系。','这一次只观察，不改变岛屿'],plan:['02','预测与布置','每一点预算，都带着一个想法。','先写预测，再选工具，点击岛上的虚线位置。布置在新一轮对照的起点生效。',`${state.actions.length} 项行动 · ${new Set(state.actions.map(a=>a.tool)).size>1?'多种条件，只能比较整体方案':'建议先只改变一种条件'}`],experiment:['03','对照运行','同一座岛，看看这次的变化。','起点、天气过程与原岛一致。方案已生效，运行中不能追加行动。','及时记录，让解释有证据'],result:['04','证据与解释','变化发生了，你们怎么解释？','打开手册，对照两次观察。用具体轮次与数量支持你们的解释。',`正在回看${state.reviewSource==='baseline'?'原岛':'方案'} · 第 ${state.reviewRound} 轮`]}[phase];
  if(copy){['phase-index','phase-label','task-title','task-description','task-foot'].forEach((id,i)=>$('#'+id).textContent=copy[i]);}
  $('#task-progress-fill').style.width=(phase==='plan'?100:frame.round/24*100)+'%';
  $('#hypothesis-button').hidden=phase!=='plan';$('#hypothesis-button').innerHTML=(state.prediction?'查看 / 修改预测':'写下我们的预测')+icon('pen');
  $('#budget').hidden=phase!=='plan';$('#budget-value').textContent=budgetLeft(state.actions);$('#plan-edits').hidden=phase!=='plan';$('#playback').hidden=['plan','result'].includes(phase);
  $('#undo-action').disabled=!state.actions.length;$('#clear-actions').disabled=!state.actions.length;
  $$('.tool').forEach(button=>{button.disabled=phase!=='plan';button.classList.toggle('selected',selectedTool===button.dataset.tool);button.classList.toggle('unaffordable',phase==='plan'&&budgetLeft(state.actions)<TOOLS[button.dataset.tool].cost);button.setAttribute('aria-pressed',String(selectedTool===button.dataset.tool));button.title=phase==='plan'?`${TOOLS[button.dataset.tool].name}，消耗 ${TOOLS[button.dataset.tool].cost} 点`:'完成原岛观察后可布置，运行中不可修改';});
  $$('.phase-path span').forEach(el=>{el.classList.toggle('current',el.dataset.phase===phase);if(el.dataset.phase===phase)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});
  const advance=$('#advance');advance.disabled=['observe','experiment'].includes(phase)&&state.round<24;
  const nextCopy=phase==='observe'?(state.round<24?'观察中':'制定方案'):phase==='plan'?'执行方案':phase==='experiment'?(state.round<24?'对照运行中':'查看对照结果'):'打开结果手册';
  advance.innerHTML=(returnFromReview?'返回当前观察':nextCopy)+icon(advance.disabled?'lock':'arrow');
  if(returnFromReview){$('#task-title').textContent='回看一轮，再继续观察。';$('#task-description').textContent='这只是回看，不会推进或改动模拟。';$('#task-foot').textContent=`正在回看${currentSource()==='baseline'?'原岛':'方案'} · 第 ${frame.round} 轮`;}
  $('#play-pause').disabled=state.round>=24;$('#step-round').disabled=state.round>=24;
  $('#record-finding').disabled=phase==='plan';
  $('#dock-tip').textContent=phase==='plan'?(selectedTool?`已选${TOOLS[selectedTool].name} · 点击虚线位置放置`:'预算共 6 点 · 选择工具，再点击岛屿') : phase==='result'?'完成探究：做过对照，并给出有证据的解释':phase==='experiment'?'方案已锁定 · 与原岛采用相同天气过程':'先完成原岛观察，再使用工具';
  $('#scene-guide span').textContent=selectedTool?'点击岛上的虚线位置 · 点已选工具取消':phase==='plan'?'先写预测，再把方案放到岛上':phase==='result'?`回看${currentSource()==='baseline'?'原岛':'方案'} · 第 ${frame.round} 轮 · 点击对象查看`:'点击草地或动物，发现更多';
  $('#note-count').textContent=state.notes.length;$('#tab-note-count').textContent=state.notes.length;
  $('#world-event').hidden=phase==='brief'||phase==='plan'||frame.weather==='晴朗';
  $('#world-event span').textContent=frame.weather==='旱季'?'旱季来临 · 溪水减少，留意草地变化':'阵雨落在岛上 · 看看草地是否开始变化';
  if(!$('#object-card').hidden)showObject($('#object-card').dataset.object);
  updatePlayback();renderWorld();
}

function showObject(type) {
  const f=currentFrame(),data={grass:['草地 · 鹿的食物',`全岛草地覆盖 ${f.grass}%。观察它变少时，鹿的数量是否也发生变化。`,'当前点击：中央草地。覆盖率是全岛读数，局部真实数据由正式模型接入。'],deer:['鹿 · 草食动物',`全岛共有 ${f.deer} 只鹿。鹿吃草，也是狼的食物。食物变少后，变化会马上发生吗？`,'场景中动物为数量示意，请以上方读数为准。'],wolf:['狼 · 捕食动物',`全岛共有 ${f.wolf} 只狼。留意鹿与狼的数量变化，哪一种变化先出现？`,'场景中动物为数量示意，请以上方读数为准。'],water:['溪流 · 岛上的水源',f.weather==='旱季'?'现在处于旱季。溪水减少，草地生长受到影响。':'溪水穿过东侧林地。记录天气变化时，草地与动物的反应。','原型局部信息为示意；真实水分与地块状态由父工程接入。']}[type];
  if(!data)return;$('#object-card').hidden=false;$('#object-card').dataset.object=type;$('#object-title').textContent=data[0];$('#object-description').textContent=data[1];$('#object-detail').textContent=data[2];$('#object-kicker').textContent=`第 ${f.round} 轮 · ${f.weather}`;emit('inspect',{type,frame:f});
}
function placeAction(slotId) {
  if(state.phase!=='plan'||!selectedTool)return;
  if(!SLOTS.some(s=>s.id===slotId)){showToast('这里不能放置。请点击岛上的虚线位置。');return;}
  if(state.actions.some(a=>a.slot===slotId)){showToast('这里已经放置了行动，请选择另一个位置。');return;}
  const tool=TOOLS[selectedTool];if(budgetLeft(state.actions)<tool.cost){showToast(`预算不足：${tool.name}需要 ${tool.cost} 点，目前剩余 ${budgetLeft(state.actions)} 点。`);return;}
  const placed=selectedTool;state.actions.push({tool:placed,slot:slotId,cost:tool.cost});recalculate();selectedTool=null;soundCue();render();emit('plan-change',{actions:structuredClone(state.actions),remaining:budgetLeft(state.actions)});showToast(`${tool.name}已布置，消耗 ${tool.cost} 点。${new Set(state.actions.map(a=>a.tool)).size>1?'改变了多种条件，只能比较整体方案。':'将在方案起点生效。'}`);
}
function openHypothesis() {$('#prediction-input').value=state.prediction;$('#reason-input').value=state.reason;$('#hypothesis-error').hidden=true;openDialog('hypothesis-dialog');}
function openRecord() {
  if(state.phase==='brief'||state.phase==='plan'&&!returnFromReview){showToast('在原岛或方案的观察阶段记录发现。');return;}
  pause();recordContext={source:currentSource(),...currentFrame()};$('#record-input').value='';$('#record-snapshot').innerHTML=`${recordContext.source==='baseline'?'原岛':'方案'} · 第 <b>${recordContext.round}</b> 轮 · ${recordContext.weather}<br>草地 ${recordContext.grass}%　鹿 ${recordContext.deer} 只　狼 ${recordContext.wolf} 只`;openDialog('record-dialog');
}
function showBook(tab=activeTab) {activeTab=tab;renderBook();openDialog('notebook');}
function finalSummary() {
  const endB=baseline[Math.min(24,state.phase==='observe'?state.round:state.phase==='brief'?0:24)];
  const planAvailable=['experiment','result'].includes(state.phase),endP=planAvailable?experiment[state.phase==='result'?24:state.round]:null;
  return `<table class="compare-summary" data-od-id="comparison-table"><thead><tr><th>生态读数</th><th>原岛 · 第 ${endB.round} 轮</th><th>${endP?`方案 · 第 ${endP.round} 轮`:'方案 · 尚未运行'}</th></tr></thead><tbody>${[['grass','草地覆盖','%'],['deer','鹿',' 只'],['wolf','狼',' 只']].map(([key,name,unit])=>`<tr><td>${name}</td><td>${endB[key]}${unit}</td><td>${endP?endP[key]+unit:'—'}</td></tr>`).join('')}</tbody></table>`;
}
function chartMarkup(metric=activeMetric) {
  const maxB=state.phase==='brief'?0:state.phase==='observe'?state.round:24,maxP=state.phase==='result'?24:state.phase==='experiment'?state.round:-1;
  const bs=baseline.slice(0,maxB+1),ps=experiment.slice(0,maxP+1),max=metric==='grass'?100:Math.ceil(Math.max(...bs.map(f=>f[metric]),...ps.map(f=>f[metric]),metric==='deer'?10:4)/5)*5;
  const point=f=>[45+f.round/24*700,153-f[metric]/max*125];
  const line=frames=>frames.map((f,i)=>`${i?'L':'M'}${point(f).join(',')}`).join(' ');
  const series=(frames,color,dash)=>!frames.length?'':`<path d="${line(frames)} L${point(frames.at(-1))[0]},153 L45,153 Z" fill="${color}" opacity=".11"/><path d="${line(frames)}" fill="none" stroke="${color}" stroke-width="2.5" ${dash?'stroke-dasharray="6 5"':''}/><circle cx="${point(frames.at(-1))[0]}" cy="${point(frames.at(-1))[1]}" r="3.5" fill="${color}"/>`;
  return `<svg class="population-chart" viewBox="0 0 780 190" preserveAspectRatio="none" role="img" aria-label="${{grass:'草地覆盖',deer:'鹿数量',wolf:'狼数量'}[metric]}随轮次变化，原岛虚线与方案实线。具体读数可通过回看选择器读取。" data-od-id="population-chart-${metric}">${[0,.5,1].map(v=>`<path d="M45 ${153-v*125}H745" stroke="var(--paper-edge)"/><text x="34" y="${157-v*125}" text-anchor="end">${Math.round(max*v)}${metric==='grass'?'%':''}</text>`).join('')}${[0,6,12,18,24].map(v=>`<text x="${45+v/24*700}" y="177" text-anchor="middle">${v}</text>`).join('')}<text x="764" y="177">轮</text>${series(bs,'var(--soft-ink)',true)}${series(ps,'var(--accent)',false)}</svg>`;
}
function reviewMarkup() {
  const source=state.reviewSource,available=source==='baseline'?(state.phase==='brief'?0:state.phase==='observe'?state.round:24):state.phase==='result'?24:state.phase==='experiment'?state.round:0;
  const round=Math.min(state.reviewRound,available),f=(source==='baseline'?baseline:experiment)[round];
  return `<div class="review-control"><h3>回到岛上，重看一轮</h3><div class="review-row"><select id="review-source" aria-label="选择原岛或方案" data-od-id="review-source"><option value="baseline" ${source==='baseline'?'selected':''}>原岛</option><option value="experiment" ${source==='experiment'?'selected':''} ${!['experiment','result'].includes(state.phase)?'disabled':''}>方案</option></select><label>轮次 <input type="range" id="review-round" min="0" max="${available}" value="${round}" data-od-id="review-round"><output id="review-output">${round} / ${available}</output></label><button class="secondary" id="view-scene" data-od-id="view-scene">回看岛屿 ${icon('arrow')}</button></div><p class="section-intro" id="review-reading" style="margin:10px 0 0">第 ${round} 轮 · ${f.weather} · 草地 ${f.grass}% · 鹿 ${f.deer} 只 · 狼 ${f.wolf} 只</p></div>`;
}
function renderBook() {
  $('#book-subtitle').textContent=`${state.team} · ${state.scenario==='drought'?'旱季挑战':'鹿群过多'} · ${state.grade==='primary'?'小学高年级':'中学'} · 演示数据`;
  $$('.book-tabs button').forEach(b=>{b.classList.toggle('selected',b.dataset.tab===activeTab);b.setAttribute('aria-pressed',String(b.dataset.tab===activeTab));});
  $('#tab-note-count').textContent=state.notes.length;
  let html='';
  if(activeTab==='notes'){
    if(!state.notes.length)html=`<div class="empty-state" data-od-id="empty-observations">${icon('book')}<h3>第一条发现，从好奇开始。</h3><p>点击岛上的草地或动物，再按“记录发现”。轮次和数量会自动记入这里。</p><button class="secondary" id="book-record" data-od-id="empty-record-action">回到岛上记录 ${icon('pen')}</button></div>`;
    else html=`<p class="section-intro">让每条发现都有时间和数量。同一轮里，也可以记录不同的观察。</p><div class="notes-columns">${['baseline','experiment'].map(source=>`<section data-od-id="notes-${source}"><h3>${source==='baseline'?'原岛观察':'方案观察'} <small>／ ${state.notes.filter(n=>n.source===source).length} 条</small></h3>${state.notes.filter(n=>n.source===source).map(n=>`<article class="note-entry" data-od-id="note-${n.id}"><div class="note-meta"><b>第 ${n.round} 轮</b><span>${n.weather}</span><span>草地 ${n.grass}% · 鹿 ${n.deer} · 狼 ${n.wolf}</span></div><p>${escapeHTML(n.text)}</p><button data-review-note="${n.id}" data-od-id="review-note-${n.id}">回看这一轮 ${icon('arrow')}</button></article>`).join('')||'<p class="small-empty">还没有这一阶段的记录。观察时按“记录发现”，把变化留在这里。</p>'}</section>`).join('')}</div>`;
  }
  if(activeTab==='compare')html=`<p class="section-intro">${state.grade==='middle'?'原岛与方案使用相同初始环境、相同随机过程和天气。曲线只显示已经观察过的轮次。':'先比较草地、鹿和狼，再说说它们之间的联系。数量多，并不一定代表更好。'}</p>${finalSummary()}${state.grade==='middle'?`<div class="chart-head"><div class="metric-picks" aria-label="曲线指标">${[['grass','草地覆盖'],['deer','鹿数量'],['wolf','狼数量']].map(([k,n])=>`<button data-metric="${k}" class="${k===activeMetric?'selected':''}" aria-pressed="${k===activeMetric}" data-od-id="metric-${k}">${n}</button>`).join('')}</div><div class="chart-legend"><span><i></i>原岛</span><span><i></i>方案</span></div></div>${chartMarkup()}`:`<div class="inline-notice">草地 → 鹿 → 狼：先找哪一种发生了变化，再看看其他生命怎样回应。</div><details data-od-id="primary-optional-chart"><summary>展开变化曲线（选看）</summary><div class="chart-legend"><span><i></i>原岛</span><span><i></i>方案</span></div>${chartMarkup('grass')}</details>`}${reviewMarkup()}`;
  if(activeTab==='plan')html=`<section class="book-section"><h3>我们的预测</h3>${state.prediction?`<div class="hypothesis-quote"><b>我们预测：</b>${escapeHTML(state.prediction)}<br><b>因为：</b>${escapeHTML(state.reason)}</div>`:'<p class="small-empty">原岛观察结束后，先写下“我们预测……因为……”，再布置方案。</p>'}${state.phase==='plan'?'<button class="secondary" id="book-edit-hypothesis" data-od-id="book-edit-hypothesis">修改预测</button>':''}<h3 style="margin-top:24px">行动清单 <small>／ 已用 ${6-budgetLeft(state.actions)} 点，剩余 ${budgetLeft(state.actions)} 点</small></h3><ol class="action-list">${state.actions.map((a,i)=>`<li data-od-id="action-log-${i+1}"><span>${i+1}. ${TOOLS[a.tool].name} <small>· ${SLOTS.find(s=>s.id===a.slot).name}</small></span><span>${a.cost} 点</span></li>`).join('')||'<li>还没有布置行动。先观察原岛，再选择工具。</li>'}</ol><div class="inline-notice">${new Set(state.actions.map(a=>a.tool)).size>1?'你们改变了多种条件：这次只能比较整体方案，不能断言某一种工具单独造成了结果。':'首轮建议只改变一种条件，便于比较。相同条件可以在不同位置重复布置。'}${state.grade==='middle'?'<br>保持一致：初始环境、随机种子、天气序列、观察时长。改变的条件：本次行动清单。':''}<br>所有行动在方案第 0 轮生效，运行过程中不追加。</div></section>`;
  if(activeTab==='report')html=`<div class="inquiry-checks"><span class="${state.phase==='result'?'':'pending'}">${icon(state.phase==='result'?'check':'lock')}完成两次对照观察</span><span class="${state.notes.length?'':'pending'}">${icon(state.notes.length?'check':'pen')}留下观察记录</span><span class="${state.evidence.trim()&&state.explanation.trim()?'':'pending'}">${icon(state.evidence.trim()&&state.explanation.trim()?'check':'pen')}写下证据与解释</span></div><p class="section-intro">不用追求最多的动物。说明你们改变了什么、看到了什么，以及证据是否支持原来的预测。</p><div class="report-fields"><label>我们用到的证据<textarea id="evidence-input" rows="6" maxlength="2000" data-od-id="evidence-input" placeholder="写出具体轮次，并比较原岛与方案的数量或变化。">${escapeHTML(state.evidence)}</textarea></label><label>我们的解释<textarea id="explanation-input" rows="6" maxlength="2000" data-od-id="explanation-input" placeholder="证据支持预测吗？草地、鹿和狼有什么联系？还有哪些不能确定的地方？">${escapeHTML(state.explanation)}</textarea></label></div><div class="inline-notice">${state.grade==='middle'?'区分“同时变化”和“导致变化”。多个条件一起改变时，说明整体方案的影响与解释的局限。':'试着把“我们看到……”和“我们认为……因为……”连起来。不能确定的地方也可以写。'}</div><div class="report-actions"><button class="primary" id="export-report" data-od-id="export-report">${icon('download')}导出小组报告</button><button class="secondary" id="retry-plan" data-od-id="retry-plan" ${state.phase!=='result'?'disabled':''}>再试一个方案</button></div><p class="section-intro" style="margin-top:16px;font-size:11px">导出为可打开、可打印的 HTML 报告。未完成时导出探究草稿；所有数值标注为原型演示。</p>`;
  $('#book-content').innerHTML=html;bindBookActions();
}
function bindBookActions() {
  $('#book-record')?.addEventListener('click',()=>{closeDialog('notebook');openRecord();});
  $('#book-edit-hypothesis')?.addEventListener('click',()=>{closeDialog('notebook');openHypothesis();});
  $$('[data-review-note]').forEach(button=>button.addEventListener('click',()=>{const note=state.notes.find(n=>n.id===button.dataset.reviewNote);reviewScene(note.source,note.round);}));
  $$('[data-metric]').forEach(button=>button.addEventListener('click',()=>{activeMetric=button.dataset.metric;renderBook();}));
  $('#review-source')?.addEventListener('change',e=>{state.reviewSource=e.target.value;renderBook();});
  $('#review-round')?.addEventListener('input',e=>{const value=Number(e.target.value),f=(state.reviewSource==='baseline'?baseline:experiment)[value];state.reviewRound=value;$('#review-output').textContent=`${value} / ${e.target.max}`;$('#review-reading').textContent=`第 ${value} 轮 · ${f.weather} · 草地 ${f.grass}% · 鹿 ${f.deer} 只 · 狼 ${f.wolf} 只`;});
  $('#view-scene')?.addEventListener('click',()=>reviewScene($('#review-source').value,Number($('#review-round').value)));
  $('#evidence-input')?.addEventListener('input',e=>state.evidence=e.target.value);
  $('#explanation-input')?.addEventListener('input',e=>state.explanation=e.target.value);
  $('#export-report')?.addEventListener('click',exportReport);
  $('#retry-plan')?.addEventListener('click',retryPlan);
}
let returnFromReview = null;
function reviewScene(source,round) {
  if(state.phase!=='result')returnFromReview={phase:state.phase,round:state.round,source,reviewRound:round};
  state.reviewSource=source;state.reviewRound=round;selectedTool=null;closeDialog('notebook');render();
  emit('review',{source,round});
}
function saveProgress() {
  try{const toSave=structuredClone(state);if(returnFromReview){toSave.phase=returnFromReview.phase;toSave.round=returnFromReview.round;}localStorage.setItem(STORE_KEY,JSON.stringify({...toSave,savedAt:new Date().toISOString()}));$('#save-status').textContent='已保存在这台电脑 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});showToast('进度已保存。下次打开可继续本次探究。');emit('save',{state:toSave});}catch{showToast('浏览器未允许本地保存，请先导出报告保留记录。');}
}
function validSaved(value) {
  if(!value||value.version!==1||!['brief','observe','plan','experiment','result'].includes(value.phase)||!['primary','middle'].includes(value.grade)||!['drought','deer'].includes(value.scenario))return false;
  if(!Number.isInteger(value.round)||value.round<0||value.round>24||![1,2,4].includes(value.speed)||!Number.isInteger(value.rotation)||!Array.isArray(value.actions)||value.actions.length>6||!Array.isArray(value.notes)||value.notes.length>1000)return false;
  if(!value.actions.every(a=>TOOLS[a.tool]&&SLOTS.some(s=>s.id===a.slot)&&a.cost===TOOLS[a.tool].cost)||new Set(value.actions.map(a=>a.slot)).size!==value.actions.length||budgetLeft(value.actions)<0)return false;
  if(!['team','prediction','reason','evidence','explanation'].every(k=>typeof value[k]==='string'&&value[k].length<=4000))return false;
  return value.notes.every(n=>typeof n.text==='string'&&n.text.length<=1000&&['baseline','experiment'].includes(n.source)&&Number.isInteger(n.round)&&n.round>=0&&n.round<=24&&/^[\w-]+$/.test(n.id)&&['grass','deer','wolf'].every(k=>Number.isFinite(n[k]))&&['晴朗','阵雨','旱季'].includes(n.weather))&&['baseline','experiment'].includes(value.reviewSource)&&Number.isInteger(value.reviewRound)&&value.reviewRound>=0&&value.reviewRound<=24;
}
function resumeGame() {
  try{const loaded=JSON.parse(localStorage.getItem(STORE_KEY));if(!validSaved(loaded))throw Error('invalid');state={...initialState(),...loaded};state.sound=false;recalculate();render();setSpeed(state.speed);showToast('已恢复保存的探究进度。');}catch{showToast('这份保存无法读取，可以重新开始探究。');}
}
function retryPlan() {
  $('#book-content').innerHTML=`<div class="empty-state"><h3>保留原岛，再试一种想法。</h3><p>新方案将清空本次方案行动、方案观察记录和解释。原岛记录保留。建议先导出本次报告。</p><button class="secondary" id="retry-export">先导出本次报告</button><button class="primary" id="confirm-retry" data-od-id="confirm-retry">开始新方案</button><button class="text-button" id="cancel-retry">返回报告</button></div>`;
  $('#retry-export').addEventListener('click',exportReport);$('#cancel-retry').addEventListener('click',()=>renderBook());$('#confirm-retry').addEventListener('click',()=>{state.phase='plan';state.round=0;state.actions=[];state.prediction='';state.reason='';state.evidence='';state.explanation='';state.notes=state.notes.filter(n=>n.source==='baseline');selectedTool=null;returnFromReview=null;recalculate();closeDialog('notebook');render();showToast('原岛记录已保留。写下新的预测，再布置方案。');});
}
function exportReport() {
  const completed=(state.phase==='result'&&!returnFromReview)&&state.evidence.trim()&&state.explanation.trim();
  const rows=Array.from({length:25},(_,r)=>{const b=baseline[r],p=experiment[r],bAvailable=r<=(state.phase==='brief'?0:state.phase==='observe'?state.round:24),pAvailable=['experiment','result'].includes(state.phase)&&r<=(state.phase==='experiment'?state.round:24);return `<tr><td>${r}</td><td>${b.weather}</td><td>${bAvailable?`${b.grass}% / ${b.deer} / ${b.wolf}`:'未观察'}</td><td>${pAvailable?`${p.grass}% / ${p.deer} / ${p.wolf}`:'未观察'}</td></tr>`;}).join('');
  const html=`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>${escapeHTML(state.team)} · 生态岛探究报告</title><style>:root{--soft-ink:oklch(43% .035 165);--accent:oklch(46% .1 170);--paper-edge:oklch(87% .028 90)}body{font-family:'Noto Sans SC','PingFang SC','Microsoft YaHei',sans-serif;color:oklch(25% .03 165);margin:40px auto;padding:0 24px;max-width:920px;line-height:1.8;font-size:16px}h1,h2,h3{line-height:1.4;font-weight:600}h1{font-size:28px}h2{font-size:22px;margin-top:32px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:9px;border-bottom:1px solid oklch(85% .02 165)}p{white-space:pre-wrap;overflow-wrap:anywhere}.notice{background:oklch(94% .025 90);padding:16px}.population-chart{width:100%;height:220px}.population-chart text{font-size:11px;fill:var(--soft-ink)}.notes-grid{display:grid;grid-template-columns:1fr 1fr;gap:28px}.note{border-bottom:1px solid var(--paper-edge);padding:10px 0}.note small{display:block} @media print{body{margin:12mm;font-size:12pt}h2{break-after:avoid}table,svg,.note{break-inside:avoid}}@media(max-width:600px){.notes-grid{grid-template-columns:1fr}}</style><h1>生态岛行动 · ${completed?'小组探究报告':'探究草稿'}</h1><p>${escapeHTML(state.team)} · ${state.scenario==='drought'?'旱季挑战':'鹿群过多'} · ${state.grade==='middle'?'中学':'小学高年级'}</p><p class="notice">本报告来自可交互设计原型。全部模拟数值为演示数据，不代表真实生态规律。轮次是模型时间，不是真实天数。${completed?'已完成两次对照并填写证据与解释；内容是否有充分依据，仍需小组与教师判断。':'本次探究尚未完成两次对照或证据解释仍待填写。'}</p><h2>我们的预测</h2><p>我们预测：${escapeHTML(state.prediction)||'尚未填写'}\n因为：${escapeHTML(state.reason)||'尚未填写'}</p><h2>行动方案</h2><p>预算已用 ${6-budgetLeft(state.actions)} / 6 点。行动在第 0 轮生效。</p><ul>${state.actions.map(a=>`<li>${TOOLS[a.tool].name} · ${SLOTS.find(s=>s.id===a.slot).name} · ${a.cost} 点</li>`).join('')||'<li>尚未布置</li>'}</ul><p>${new Set(state.actions.map(a=>a.tool)).size>1?'同时改变多种条件，只能比较整体方案，不能判断单一工具的因果作用。':'改变一种条件，使用相同初始环境、随机过程与天气序列进行对照。'}</p><h2>对照结果</h2>${finalSummary()}<p>虚线：原岛；实线：方案。仅展示已观察的轮次。</p>${['grass','deer','wolf'].map(m=>`<h3>${{grass:'草地覆盖',deer:'鹿数量',wolf:'狼数量'}[m]}</h3>${chartMarkup(m)}`).join('')}<h2>观察记录</h2><div class="notes-grid">${['baseline','experiment'].map(source=>`<section><h3>${source==='baseline'?'原岛':'方案'}</h3>${state.notes.filter(n=>n.source===source).map(n=>`<div class="note"><small>第 ${n.round} 轮 · ${n.weather} · 草地 ${n.grass}% · 鹿 ${n.deer} · 狼 ${n.wolf}</small><p>${escapeHTML(n.text)}</p></div>`).join('')||'<p>尚无记录</p>'}</section>`).join('')}</div><h2>证据与解释</h2><h3>证据</h3><p>${escapeHTML(state.evidence)||'尚未填写'}</p><h3>解释</h3><p>${escapeHTML(state.explanation)||'尚未填写'}</p><h2>逐轮数据</h2><p>每组数据按“草地覆盖 / 鹿数量 / 狼数量”排列。</p><table><thead><tr><th>轮次</th><th>天气</th><th>原岛</th><th>方案</th></tr></thead><tbody>${rows}</tbody></table></html>`;
  const blob=new Blob([html],{type:'text/html;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`生态岛行动-${state.team.replace(/[\\/:*?"<>|]/g,'-')}-${completed?'报告':'草稿'}.html`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);showToast(completed?'报告已导出，可用浏览器打开或打印。':'已导出探究草稿，未完成部分已如实标注。');emit('export',{completed:!!completed});
}

$$('[data-grade]').forEach(button=>button.addEventListener('click',()=>{state.grade=button.dataset.grade;$$('[data-grade]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});}));
$$('[data-scenario]').forEach(button=>button.addEventListener('click',()=>{state.scenario=button.dataset.scenario;$$('[data-scenario]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});$('.paper-eyebrow>span').textContent=state.scenario==='drought'?'01 / 02':'02 / 02';$('.brief-intro').innerHTML=state.scenario==='drought'?'草地变少，鹿和狼会怎样？<br>先观察，再用你们的方案寻找答案。':'鹿群变多，岛屿会一直繁盛吗？<br>先观察，再用你们的方案寻找答案。';recalculate();render();}));
$('#enter-island').addEventListener('click',()=>{state.team=$('#team-input').value.trim()||'第1小队';state.phase='observe';state.round=0;render();$('#play-pause').focus();emit('start',{scenario:state.scenario,grade:state.grade,team:state.team});});
$('#resume-game').addEventListener('click',resumeGame);
$('#play-pause').addEventListener('click',()=>playing?pause():play());
$('#step-round').addEventListener('click',()=>{pause();advanceRound();});
function setSpeed(speed){state.speed=Number(speed);$('#speed-select').value=String(state.speed);$$('[data-speed]').forEach(b=>{b.classList.toggle('selected',Number(b.dataset.speed)===state.speed);b.setAttribute('aria-pressed',String(Number(b.dataset.speed)===state.speed));});if(playing){pause();play();}}
$$('[data-speed]').forEach(button=>button.addEventListener('click',()=>setSpeed(button.dataset.speed)));
$('#speed-select').addEventListener('change',event=>setSpeed(event.target.value));
$('#advance').addEventListener('click',()=>{
  pause();$('#object-card').hidden=true;
  if(returnFromReview){state.phase=returnFromReview.phase;state.round=returnFromReview.round;returnFromReview=null;render();return;}
  if(state.phase==='observe'&&state.round===24){state.phase='plan';state.round=0;render();showToast('原岛记录已保留。先写预测，再布置方案。');}
  else if(state.phase==='plan'){
    if(!state.prediction.trim()||!state.reason.trim()){openHypothesis();$('#hypothesis-error').hidden=false;return;}
    if(!state.actions.length){showToast('还没有布置行动。选择一种工具，再点击岛上的虚线位置。');return;}
    state.phase='experiment';state.round=0;selectedTool=null;recalculate();render();emit('execute',{actions:structuredClone(state.actions),seed:62,rounds:24});showToast('方案从原始环境重新开始。点击播放，进行第二次观察。');
  }else if(state.phase==='experiment'&&state.round===24){state.phase='result';state.reviewSource='experiment';state.reviewRound=24;render();showBook('compare');}
  else if(state.phase==='result')showBook('compare');
});
$$('[data-tool]').forEach(button=>button.addEventListener('click',()=>{if(state.phase!=='plan')return;const type=button.dataset.tool;if(budgetLeft(state.actions)<TOOLS[type].cost){showToast(`预算不足：${TOOLS[type].name}需要 ${TOOLS[type].cost} 点，目前剩余 ${budgetLeft(state.actions)} 点。可撤销已有行动。`);return;}selectedTool=selectedTool===type?null:type;$('#object-card').hidden=true;render();}));
$('#scene-mount').addEventListener('click',event=>{const slot=event.target.closest('[data-slot]');if(slot){placeAction(slot.dataset.slot);return;}if(selectedTool){showToast('这里不能放置。请点击岛上的虚线位置，不会扣除预算。');return;}const object=event.target.closest('[data-object]');if(object)showObject(object.dataset.object);else $('#object-card').hidden=true;});
$('#scene-mount').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){const target=event.target.closest('[data-slot],[data-object]');if(target){event.preventDefault();target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}}});
$('#close-object').addEventListener('click',()=>$('#object-card').hidden=true);
$('#undo-action').addEventListener('click',()=>{if(state.phase!=='plan')return;const action=state.actions.pop();selectedTool=null;recalculate();render();if(action)showToast(`已撤销${TOOLS[action.tool].name}，退回 ${action.cost} 点。`);});
$('#clear-actions').addEventListener('click',()=>{if(state.phase!=='plan')return;state.actions=[];selectedTool=null;recalculate();render();showToast('已清空布置，预算恢复为 6 点。');});
$('#hypothesis-button').addEventListener('click',openHypothesis);
$('#hypothesis-form').addEventListener('submit',event=>{event.preventDefault();const prediction=$('#prediction-input').value.trim(),reason=$('#reason-input').value.trim();if(!prediction||!reason){$('#hypothesis-error').hidden=false;(!prediction?$('#prediction-input'):$('#reason-input')).focus();return;}state.prediction=prediction;state.reason=reason;closeDialog('hypothesis-dialog');render();showToast('预测已记入手册。现在可以布置并执行方案。');});
$('#record-finding').addEventListener('click',openRecord);
$('#record-form').addEventListener('submit',event=>{event.preventDefault();const text=$('#record-input').value.trim();if(!text){$('#record-input').setCustomValidity('请写下一条具体发现。');$('#record-input').reportValidity();return;}state.notes.push({...recordContext,text,id:`n-${Date.now()}-${state.notes.length}`});closeDialog('record-dialog');render();showToast('发现已记入手册，轮次和数量一并保存。');});
$('#record-input').addEventListener('input',()=>$('#record-input').setCustomValidity(''));
$('#open-book').addEventListener('click',()=>showBook());
$$('[data-tab]').forEach(button=>button.addEventListener('click',()=>{activeTab=button.dataset.tab;renderBook();}));
$$('[data-close]').forEach(button=>button.addEventListener('click',()=>closeDialog(button.dataset.close)));
$$('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}}));
function renderRoles(){const roles=[['观察员','寻找变化，提醒小队停下来观察'],['操作员','播放模拟，按讨论结果放置工具'],['记录员','记下发现，整理证据与解释']];$('#role-list').innerHTML=roles.map(([name,desc],i)=>`<div class="role-row" data-od-id="role-${i}"><span>${i+1}</span><div><b>${name}</b><small>${desc}</small></div><b>同学 ${(i+state.rotation)%3+1}</b></div>`).join('');}
$('#open-roles').addEventListener('click',()=>{renderRoles();openDialog('roles-dialog');});
$('#rotate-now').addEventListener('click',()=>{state.rotation=(state.rotation+1)%3;renderRoles();emit('roles',{rotation:state.rotation});});
$('#sound-toggle').addEventListener('click',()=>{state.sound=!state.sound;$('#sound-toggle').innerHTML=icon(state.sound?'sound':'mute');$('#sound-toggle').setAttribute('aria-pressed',String(state.sound));$('#sound-toggle').setAttribute('aria-label',state.sound?'关闭声音':'开启声音');$('#sound-toggle').title=state.sound?'关闭声音':'开启声音';soundCue();showToast(state.sound?'提示音已开启。':'声音已关闭。');});
$('#open-help').addEventListener('click',()=>openDialog('help-dialog'));
$('#save-progress').addEventListener('click',saveProgress);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&selectedTool){selectedTool=null;render();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});

window.EcoIslandPrototype = {
  version:1,getState:()=>structuredClone(state),getFrames:()=>({baseline:structuredClone(baseline),experiment:structuredClone(experiment)}),
  inspect:showObject,place:placeAction,pause,
  installAdapter(next){pause();adapter=next;$('#island-world').hidden=true;$('#island-world').style.display='none';next.mount($('#scene-mount'),{onInspect:showObject,onPlace:placeAction,onInvalidPlacement:()=>showToast('这里不能放置。请点击可放置的位置。')});recalculate();render();},
  replaceFrames(data){for(const source of ['baseline','experiment'])if(!Array.isArray(data[source])||data[source].length!==25||!data[source].every((f,i)=>f.round===i&&['grass','deer','wolf'].every(k=>Number.isFinite(f[k]))&&typeof f.weather==='string'))throw new Error('Each run must provide 25 valid frames, from round 0 to 24.');baseline=structuredClone(data.baseline);experiment=structuredClone(data.experiment);render();}
};
recalculate();buildWorld();render();
try{$('#resume-game').hidden=!validSaved(JSON.parse(localStorage.getItem(STORE_KEY)));}catch{$('#resume-game').hidden=true;}
