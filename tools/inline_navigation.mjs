
import fs from 'node:fs';
const routes = [
  ['index.html', 'Overview'], ['MD_Exam_Prep.html', 'Maryland Exam Prep'],
  ['VA_Exam_Prep.html', 'Virginia Exam Prep'], ['GA_Exam_Prep.html', 'Georgia Exam Prep'],
  ['MD_Conversation_Lab.html', 'Client Conversation Lab'], ['Coach_Huddle.html', 'Coach Huddle'],
];
const css = [
  '<!-- BEGIN ihub-navigation-style -->','<style>',
  '.ih-nav{box-sizing:border-box;position:sticky;top:0;z-index:110;background:#152738;color:#f6f9fc;border-bottom:1px solid #345063;text-align:left;flex:0 0 auto}',
  '.ih-nav *, .ih-nav *::before, .ih-nav *::after{box-sizing:border-box}',
  '.ih-nav details{position:relative;max-width:1080px;margin:0 auto}',
  '.ih-nav summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:46px;padding:6px 15px;list-style:none;cursor:pointer;font:700 .875rem/1.25 system-ui,sans-serif}',
  '.ih-nav summary::-webkit-details-marker{display:none}',
  '.ih-nav .ih-current{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#eef5ff}',
  '.ih-nav .ih-switch{color:#b9e8db;white-space:nowrap}',
  '.ih-nav .ih-switch::after{content:" +"}',
  '.ih-nav details[open] .ih-switch::after{content:" −"}',
  '.ih-nav .ih-panel{position:absolute;right:0;top:100%;width:min(100%,380px);max-height:calc(80vh - 48px);overflow:auto;background:#152738;border:1px solid #45657b;padding:8px 12px 12px;border-radius:0 0 12px 12px;box-shadow:0 9px 24px #0a192650}',
  '.ih-nav a{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;min-height:44px;border-radius:7px;color:#f6f9fc;text-decoration:none;font:600 .875rem/1.25 system-ui,sans-serif}',
  '.ih-nav a:hover,.ih-nav a[aria-current="page"]{background:#29455b}',
  '.ih-nav a span{color:#b9e8db;font-size:.75rem}',
  '.ih-nav summary:focus-visible,.ih-nav a:focus-visible{outline:2px solid #a0e9cf;outline-offset:-3px}',
  '.ih-nav p{margin:8px 10px 0;padding:0;color:#d2e0ec;font:400 .75rem/1.4 system-ui,sans-serif}',
  '</style>','<!-- END ihub-navigation-style -->',
].join('\n');
function nav(page,label) {
  const links = routes.map(([href,text]) => href===page
    ? '      <a aria-current="page" href="'+href+'">'+text+' <span>Current</span></a>'
    : '      <a href="'+href+'">'+text+'</a>').join('\n');
  return [
    '<!-- BEGIN ihub-navigation -->','<nav class="ih-nav" aria-label="Insurance Hub modes">',
    '  <details>',
    '    <summary><span class="ih-current">'+label+'</span><span class="ih-switch">Switch mode</span></summary>',
    '    <div class="ih-panel">',links,
    '      <p>Switching pages ends unfinished sessions. Open another mode in a new tab to keep yours open.</p>',
    '    </div>','  </details>','</nav>','<!-- END ihub-navigation -->',
  ].join('\n');
}
const check = process.argv.includes('--check');
let stale=false;
for (const [page,label] of routes) {
  const url=new URL('../'+page,import.meta.url);
  const before=fs.readFileSync(url,'utf8').replace(/\r\n/g,'\n');
  const clean=before.replace(/<!-- BEGIN ihub-navigation-style -->[\s\S]*?<!-- END ihub-navigation-style -->\n/g,'')
    .replace(/<!-- BEGIN ihub-navigation -->[\s\S]*?<!-- END ihub-navigation -->\n/g,'');
  if (!clean.includes('</head>') || !clean.includes('<body>')) throw new Error('No insertion point in '+page);
  const next=clean.replace('</head>',()=>css+'\n</head>').replace('<body>',()=>'<body>\n'+nav(page,label));
  if (next===before) continue;
  stale=true;
  if (check) console.error('Navigation out of date: '+page);
  else fs.writeFileSync(url,next);
}
if (check&&stale) process.exitCode=1;
else console.log('hub-navigation: '+routes.length+' offline pages');
