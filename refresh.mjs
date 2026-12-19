// Run with Node 22+ from any working directory. No packages required.
// Query only the owner's public repositories, never the authenticated user's private list.
import { readFileSync, writeFileSync } from 'node:fs'
const root = new URL('./',import.meta.url)
const owner = 'roguefort-dev'
const keypad = 'Keypad-keychron-c100-midi-pad'
const headers = { Accept:'application/vnd.github+json' }
if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer '+process.env.GITHUB_TOKEN
async function get(path, optional = false) {
  const response = await fetch('https://api.github.com/'+path,{headers,signal:AbortSignal.timeout(20000)})
  if(optional && [404,409].includes(response.status)) return null
  if(!response.ok) throw new Error(path+' returned '+response.status)
  return response.json()
}
const repos = []
for(let page=1;;page++){
  const batch = await get('users/'+owner+'/repos?type=owner&per_page=100&sort=pushed&page='+page)
  repos.push(...batch.filter(r=>r.visibility==='public' && !r.private && !r.fork &&
    r.name.toLowerCase()!==owner && r.owner.login.toLowerCase()===owner))
  if(batch.length<100)break
}
const byLang = new Map()
const recent = []
const summaries = {
  '065879eb':'Added a Windows app for saving videos from X.',
  '65655bd2':'Compared rules, keyword search and embeddings for finding performance issues.',
  '4a77e9c0':'Added direct kernel editing to HyperBlur.'
}
function plain(text){
  return text.split('\n')[0].replace(/[^a-zA-Z0-9 ,.:()'!-]/g,' ').replace(/\s+/g,' ').trim().slice(0,95)
}
for(const repo of repos){
  const api = 'repos/'+owner+'/'+encodeURIComponent(repo.name)
  const languages = await get(api+'/languages')
  for(const [lang,bytes] of Object.entries(languages)){
    const name=lang.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    byLang.set(name,(byLang.get(name)||0)+bytes)
  }
  const [tip] = await get(api+'/commits?per_page=1',true) || []
  if(!tip)continue
  let date=tip.commit.committer.date, href=tip.html_url
  const label=repo.name===keypad?'Keypad':repo.name
  let title=summaries[tip.sha.slice(0,8)] || plain(tip.commit.message) || 'Updated the default branch.'
  const release=await get(api+'/releases/latest',true)
  if(release && !release.draft && release.published_at>=date){
    date=release.published_at
    href=repo.html_url+'/releases/tag/'+encodeURIComponent(release.tag_name)
    title=repo.name===keypad?'Published a QMK firmware build for the Keychron C100.':
      'Released '+plain(release.name||release.tag_name)+'.'
  }
  recent.push({date,href,label,title})
}
if(!recent.length || !byLang.size)throw new Error('Empty API results, leaving profile unchanged')

const sum = [...byLang.values()].reduce((a,b)=>a+b,0)
const list = [...byLang].sort((a,b)=>b[1]-a[1]).slice(0,5)
const rest = sum-list.reduce((t,[,n])=>t+n,0)
if(rest)list.push(['Other',rest])
const colors = ['#b49aff','#ff9d74','#74d9cb','#f295c6','#83affc','#d6d3e2']
const dateString = date => new Date(date).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})
const desc = repos.length+' public repos · forks excluded · '+new Date().toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'})
const legend=list.map(([name,n])=>name+' '+(n*100/sum).toFixed(1)+'%')
let chart='<svg xmlns="http://www.w3.org/2000/svg" width="940" height="228" viewBox="0 0 940 228"><title>'+legend.join(', ')+'</title>'
chart+='<rect width="940" height="228" rx="16" fill="#161523"/><g font-family="Arial, sans-serif" fill="#f3efff">'
chart+='<style>@media(max-width:540px){.compact{font-size:29px}.caption{font-size:30px}.date{display:none}}</style><text class="caption" x="30" y="46" font-weight="bold" font-size="25">Code by size</text><text class="date" x="909" y="45" text-anchor="end" fill="#cbc4dc" font-size="21">'+desc+'</text>'
chart+='<clipPath id="bar"><rect x="30" y="71" width="880" height="17" rx="8"/></clipPath>'
let start=30
list.forEach(([name,n],i)=>{
 const length=n/sum*880, x=30+(i%3)*303, y=138+Math.floor(i/3)*52
 chart+='<rect clip-path="url(#bar)" x="'+start+'" y="71" width="'+Math.max(0,length-2)+'" height="17" fill="'+colors[i]+'"/>'
 chart+='<circle cx="'+(x+8)+'" cy="'+(y-8)+'" r="8" fill="'+colors[i]+'"/><text x="'+(x+26)+'" y="'+y+'" class="compact" font-size="24">'+name+'</text><text x="'+(x+271)+'" y="'+y+'" text-anchor="end" fill="#d0cbe1" class="compact" font-size="23">'+(n*100/sum).toFixed(1)+'%</text>'
 start+=length
})
chart+='</g></svg>'
const feed=recent.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3).map(item=>
 '- `'+dateString(item.date)+'` · **['+item.label+']('+item.href+')** — '+item.title).join('\n')
const readme = new URL('README.md',root)
const md=readFileSync(readme,'utf8').replace(/<!-- updates:start -->[\s\S]*?<!-- updates:end -->/,()=> '<!-- updates:start -->\n'+feed+'\n<!-- updates:end -->')
writeFileSync(new URL('assets/languages.svg',root),chart)
writeFileSync(readme,md)
console.log(desc,legend)
