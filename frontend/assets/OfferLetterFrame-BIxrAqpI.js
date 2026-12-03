import{n as e}from"./rolldown-runtime-WkwZ5CU-.js";import{d as t,m as n}from"./vendor-react-Dzkut4Th.js";import{t as r}from"./clsx-DB0hHKMi.js";var i=e(n(),1),a=t(),o=`
<style id="offer-letter-protection">
  *, *::before, *::after {
    user-select: none !important;
    -webkit-user-select: none !important;
    -moz-user-select: none !important;
    -ms-user-select: none !important;
  }
  @media print {
    html, body { display: none !important; visibility: hidden !important; }
  }
</style>
<script>
  document.addEventListener('contextmenu', function(e) { e.preventDefault(); });
  document.addEventListener('copy', function(e) { e.preventDefault(); });
  document.addEventListener('cut', function(e) { e.preventDefault(); });
  document.addEventListener('dragstart', function(e) { e.preventDefault(); });
<\/script>
`;function s(e){return e.includes(`</head>`)?e.replace(`</head>`,`${o}</head>`):`${o}${e}`}function c(e){let t=e.key.toLowerCase();(e.ctrlKey||e.metaKey)&&[`p`,`s`,`c`,`a`,`u`].includes(t)&&e.preventDefault(),t===`printscreen`&&e.preventDefault()}function l({html:e,title:t=`Offer letter`,className:n,restrictCopy:o=!1}){let l=(0,i.useRef)(null),[u,d]=(0,i.useState)(960),f=(0,i.useMemo)(()=>{let t=o?s(e):e,n=new Blob([t],{type:`text/html;charset=utf-8`});return URL.createObjectURL(n)},[e,o]);return(0,i.useEffect)(()=>{if(o)return document.addEventListener(`keydown`,c),()=>document.removeEventListener(`keydown`,c)},[o]),(0,i.useEffect)(()=>()=>URL.revokeObjectURL(f),[f]),(0,i.useEffect)(()=>{let e=l.current;if(!e)return;let t=()=>{try{let t=e.contentDocument,n=t?.body,r=t?.documentElement;if(!n)return;let i=Math.max(n.scrollHeight,n.offsetHeight,r?.scrollHeight??0,r?.offsetHeight??0);d(Math.max(640,i+24))}catch{d(2400)}};e.addEventListener(`load`,t);let n=window.setTimeout(t,150);return()=>{e.removeEventListener(`load`,t),window.clearTimeout(n)}},[f]),(0,a.jsxs)(`div`,{className:r(`relative`,o&&`offer-letter-protected`),onContextMenu:o?e=>e.preventDefault():void 0,children:[(0,a.jsx)(`iframe`,{ref:l,title:t,src:f,className:r(`w-full border rounded-xl bg-slate-100`,n),style:{height:`${u}px`},sandbox:`allow-same-origin`}),o&&(0,a.jsx)(`div`,{className:`offer-letter-watermark`,"aria-hidden":`true`})]})}export{l as t};