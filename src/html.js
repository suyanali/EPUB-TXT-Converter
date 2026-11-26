import * as OpenCC from 'opencc-js';
const BLOCKS=new Set(['p','div','section','article','blockquote','pre','li','h1','h2','h3','h4','h5','h6','dt','dd','tr']);
const HEADINGS=new Set(['h1','h2','h3','h4','h5','h6']);
const normalize=s=>s.replace(/\u00a0/g,' ').replace(/[\t ]+/g,' ').trim();
export function extractHtml(doc,keepHeadings=true,mode='all'){
  doc.querySelectorAll('script,style,svg,nav,iframe,canvas,form,button,noscript,template,header,footer,aside,[hidden],[aria-hidden="true"], [role="navigation"], [role="banner"], [role="contentinfo"]').forEach(n=>n.remove());
  let root=doc.body||doc.documentElement;
  if(mode==='auto'){
    const candidates=[...root.querySelectorAll('article,main,[role="main"],#content,.content,#chapter,.chapter,.read-content,.book-content')];
    const scored=candidates.map(el=>({el,score:(el.textContent||'').trim().length})).sort((a,b)=>b.score-a.score);
    if(scored[0]?.score>=Math.max(150,(root.textContent||'').trim().length*.35))root=scored[0].el;
  }
  const parts=[];let buffer='';
  function flush(heading=false){for(const segment of buffer.split(/\n(?:[ \t]*\n)+/)){const cleaned=segment.split('\n').map(normalize).join('\n').trim();if(cleaned)parts.push({text:cleaned,heading});}buffer='';}
  function walk(node){if(node.nodeType===3){buffer+=(node.nodeValue||'').replace(/[\t\r\n\f ]+/g,' ');return;}if(node.nodeType!==1)return;const tag=node.localName?.toLowerCase();if(['img','video','audio'].includes(tag))return;if(tag==='br'){buffer+='\n';return;}if(tag==='hr'){flush();parts.push({text:'---',heading:false});return;}if(HEADINGS.has(tag)&&!keepHeadings)return;const block=BLOCKS.has(tag);if(block)flush();for(const child of node.childNodes)walk(child);if(block)flush(HEADINGS.has(tag));}
  for(const child of root.childNodes)walk(child);flush();return parts;
}
export function renderText(parts,options){const lines=[];let chapter=0;for(const p of parts){let text=p.text.replace(/\r/g,'').trim();if(!text)continue;if(p.heading&&options.numberChapters){chapter++;text=`${String(chapter).padStart(2,'0')} ${text}`;}if(options.layout==='novel'&&!p.heading)text='　　'+text.replace(/^　+/, '');if(options.layout==='compact')lines.push(text);else if(options.layout==='novel'&&p.heading)lines.push('\n\n'+text+'\n');else lines.push(text);}return (options.layout==='compact'?lines.join('\n'):lines.join('\n\n')).replace(/\n{4,}/g,'\n\n\n').replace(/^\n+|\n+$/g,'')+'\n';}
export function finalize(parts,options,title){if(!parts.length)throw new Error('找不到可擷取的文字內容。');let text=renderText(parts,options);if(options.convert!=='none'){const converter=OpenCC.Converter({from:'cn',to:options.convert==='twp'?'twp':'tw'});text=converter(text);}return {text,title,chapters:parts.filter(p=>p.heading).length};}
function decodeBytes(bytes,encoding){try{return new TextDecoder(encoding,{fatal:true}).decode(bytes);}catch{return null;}}
export async function convertHtml(file,options){const bytes=await file.arrayBuffer();const sample=new TextDecoder('windows-1252').decode(bytes.slice(0,8192));const meta=sample.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]||sample.match(/<\?xml[^>]+encoding\s*=\s*["']([^"']+)/i)?.[1];let text=null;const bom=new Uint8Array(bytes.slice(0,3));if(bom[0]===0xef&&bom[1]===0xbb&&bom[2]===0xbf)text=decodeBytes(bytes,'utf-8');if(!text&&meta)text=decodeBytes(bytes,meta);if(!text)text=decodeBytes(bytes,'utf-8');if(!text)for(const enc of ['gb18030','big5','windows-1252']){text=decodeBytes(bytes,enc);if(text)break;}if(!text)throw new Error('無法辨識 HTML 編碼。');const doc=new DOMParser().parseFromString(text,'text/html');const title=doc.querySelector('title')?.textContent?.trim()||file.name.replace(/\.html?$/i,'');return finalize(extractHtml(doc,options.chapters,options.htmlMode||'auto'),options,title);}
