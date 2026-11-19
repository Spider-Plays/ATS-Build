import{n as e}from"./rolldown-runtime-WkwZ5CU-.js";import{h as t,t as n}from"./vendor-react-BsxQzjHC.js";import{t as r}from"./clsx-DB0hHKMi.js";var i=e(t(),1),a=n(),o=`C:/ATS Source Code/src/components/offers/OfferLetterFrame.tsx`,s=`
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
`;function c(e){return e.includes(`</head>`)?e.replace(`</head>`,`${s}</head>`):`${s}${e}`}function l(e){let t=e.key.toLowerCase();(e.ctrlKey||e.metaKey)&&[`p`,`s`,`c`,`a`,`u`].includes(t)&&e.preventDefault(),t===`printscreen`&&e.preventDefault()}function u({html:e,title:t=`Offer letter`,className:n,restrictCopy:s=!1}){let u=(0,i.useRef)(null),[d,f]=(0,i.useState)(960),p=(0,i.useMemo)(()=>{let t=s?c(e):e,n=new Blob([t],{type:`text/html;charset=utf-8`});return URL.createObjectURL(n)},[e,s]);return(0,i.useEffect)(()=>{if(s)return document.addEventListener(`keydown`,l),()=>document.removeEventListener(`keydown`,l)},[s]),(0,i.useEffect)(()=>()=>URL.revokeObjectURL(p),[p]),(0,i.useEffect)(()=>{let e=u.current;if(!e)return;let t=()=>{try{let t=e.contentDocument,n=t?.body,r=t?.documentElement;if(!n)return;let i=Math.max(n.scrollHeight,n.offsetHeight,r?.scrollHeight??0,r?.offsetHeight??0);f(Math.max(640,i+24))}catch{f(2400)}};e.addEventListener(`load`,t);let n=window.setTimeout(t,150);return()=>{e.removeEventListener(`load`,t),window.clearTimeout(n)}},[p]),(0,a.jsxDEV)(`div`,{className:r(`relative`,s&&`offer-letter-protected`),onContextMenu:s?e=>e.preventDefault():void 0,children:[(0,a.jsxDEV)(`iframe`,{ref:u,title:t,src:p,className:r(`w-full border rounded-xl bg-slate-100`,n),style:{height:`${d}px`},sandbox:`allow-same-origin`},void 0,!1,{fileName:o,lineNumber:107,columnNumber:7},this),s&&(0,a.jsxDEV)(`div`,{className:`offer-letter-watermark`,"aria-hidden":`true`},void 0,!1,{fileName:o,lineNumber:116,columnNumber:9},this)]},void 0,!0,{fileName:o,lineNumber:103,columnNumber:5},this)}export{u as t};