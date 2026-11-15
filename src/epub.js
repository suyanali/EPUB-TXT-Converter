import JSZip from 'jszip';
import {extractHtml,finalize} from './html.js';
const xml = text => new DOMParser().parseFromString(text, 'application/xml');
const xhtml = text => new DOMParser().parseFromString(text, 'text/html');
const byLocal = (root, name) => [...root.getElementsByTagName('*')].filter(e => e.localName === name);
const attr = (el, key) => el?.getAttribute(key) || '';
const resolve = (relative, base) => {
  const path = (base.split('/').slice(0,-1).concat(relative.split('/')));
  const out=[];
  for (const part of path) { if (!part || part === '.') continue; if (part === '..') out.pop(); else out.push(part); }
  return out.join('/');
};
export async function convertEpub(file, options) {
  let zip;
  try { zip=await JSZip.loadAsync(file); } catch { throw new Error('無法解開 EPUB：檔案可能損壞或不是 EPUB。'); }
  const container=zip.file('META-INF/container.xml');
  if (!container) throw new Error('缺少 META-INF/container.xml，並非有效 EPUB。');
  const c=xml(await container.async('string'));
  const opfPath=attr(byLocal(c,'rootfile')[0],'full-path');
  if (!opfPath) throw new Error('找不到 EPUB 套件描述檔。');
  const opfFile=zip.file(opfPath);
  if (!opfFile) throw new Error('找不到 EPUB OPF 檔案。');
  const opf=xml(await opfFile.async('string'));
  const items=new Map(byLocal(opf,'item').map(el=>[attr(el,'id'),{href:attr(el,'href'),media:attr(el,'media-type'),properties:attr(el,'properties')} ]));
  const refs=byLocal(opf,'itemref');
  const metadataTitle=byLocal(opf,'title')[0]?.textContent?.trim() || file.name.replace(/\.epub$/i,'');
  const parts=[];
  for (const ref of refs) {
    if (attr(ref,'linear')==='no') continue;
    const item=items.get(attr(ref,'idref'));
    if (!item || !/xhtml|html/i.test(item.media)) continue;
    if (options.removeToc && item.properties.split(/\s+/).includes('nav')) continue;
    const path=resolve(decodeURI(item.href.split('#')[0]),opfPath);
    const entry=zip.file(path);
    if (!entry) continue;
    const html=await entry.async('string');
    const doc=xhtml(html);
    if (options.removeToc && /(?:^|\/)(?:toc|nav|contents)(?:\.[^/]*)?$/i.test(path) && doc.querySelector('nav, [epub\\:type="toc"]')) continue;
    parts.push(...extractHtml(doc,options.chapters));
  }
  if (!parts.length) throw new Error('沒有找到可擷取的正文，可能是圖片型或不支援的 EPUB。');
  return finalize(parts,options,metadataTitle);
}
