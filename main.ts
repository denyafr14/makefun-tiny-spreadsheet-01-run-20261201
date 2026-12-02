import F from'node:fs';
const{MAKEFUN_INPUT_DIR:I0='/input',MAKEFUN_OUTPUT_DIR:O0='/output'}=process.env;
const I=v=>v&&v[0]=='#';
const NT=/^\s*([+-]?\d+(?:\.\d*)?)\s*(%?)\s*$/;
let m;
const N=v=>typeof v=='number'?v:v==null?0:I(v)?v:typeof v=='boolean'?+v:(m=NT.exec(v))?m[2]=='%'?+m[1]/100:+m[1]:'#VALUE!';
const T=v=>typeof v=='string'?v:v==null?'':I(v)?v:typeof v=='boolean'?v?'TRUE':'FALSE':''+(+v.toPrecision(15));
const U=v=>typeof v=='boolean'?v:I(v)?v:v==null?false:typeof v=='number'?!!v:(v=v.toUpperCase())=='TRUE'?true:v=='FALSE'?false:'#VALUE!';
const R=v=>typeof v=='number'?0:typeof v=='string'?1:2;
const Z=w=>typeof w=='number'?0:typeof w=='string'?'':false;
const O=(a,b)=>{a??=Z(b);b??=Z(a);let x=R(a),y=R(b);if(x!=y)return x<y?-1:1;if(x==1)a=a.toLowerCase(),b=b.toLowerCase();return a<b?-1:a>b?1:0};
const L=(v,l,t)=>{let f=-1;for(let k=0;k<l.length;k++){let x=l[k];if(x==null||I(x)||R(x)!=R(v))continue;let o=O(x,v);if(t==0){if(o==0)return k}else if(t==1?o<=0:o>=0)f=k;else break}return f};
const TK=s=>{let o=[],R=/\d+\.?\d*|"[^"]*"|\$?\w[\w$]*|<>|<=|>=|[-+*/^&=<>%(),:]/y;for(;R.lastIndex<s.length;){let x=R.exec(s);if(!x)throw 0;o.push(x[0])}return o};
let q,p;
const OP=v=>p<q.length&&q[p]==v;
const PC={'=':1,'<>':1,'<':1,'>':1,'<=':1,'>=':1,'&':2,'+':3,'-':3,'*':4,'/':4,'^':5};
const RC=s=>(s=s.replaceAll('$',''),[s.charCodeAt(0)-64,+s.slice(1)]);
const PR=()=>{
  let t=q[p++];
  if(!t)throw 0;
  if(t[0]>='0'&&t[0]<='9')return()=>+t;
  if(t[0]=='"')return()=>t.slice(1,-1);
  if(t=='('){let a=PE(0);if(!OP(')'))throw 0;p++;return a}
  if(/^\$?[A-Z]\$?[1-9]\d*$/.test(t)){let[c,r]=RC(t);if(OP(':')){p++;let[d,w]=RC(q[p++]),g=[c,r,d,w];let f=()=>'#VALUE!';return f.r=g,f}let g=[c,r,c,r];let f=()=>V(c,r);return f.r=g,f}
  if(OP('(')){p++;let g=[];for(;!OP(')');){g.push(PE(0));if(!OP(','))break;p++}if(!OP(')'))throw 0;p++;return FN[t]?()=>FN[t](g):()=>'#NAME?'}
  return()=>t=='TRUE'?true:t=='FALSE'?false:'#NAME?';
};
const PE=n=>{
  let a;
  if(OP('-')||OP('+')){let o=q[p++],b=PE(6);a=o=='-'?()=>{let x=N(b());return I(x)?x:-x}:()=>b()}
  else a=PR();
  while(OP('%')){p++;let b=a;a=()=>{let x=N(b());return I(x)?x:x/100}}
  for(;;){let t=q[p];if(!t)break;let r=PC[t];if(!r||r<n)break;p++;let b=PE(r+1),c=a;a=()=>B(t,c(),b())}
  return a;
};
const PF=s=>{q=TK(s);p=0;return PE(0)};
const B=(o,a,b)=>{
  if(o=='&'){let s=T(a),t=T(b);return I(s)?s:I(t)?t:s+t}
  if('=<<=>>=<>'.includes(o)){if(I(a))return a;if(I(b))return b;let c=O(a,b);return{'=':c==0,'<>':c!=0,'<':c<0,'>':c>0,'<=':c<=0,'>=':c>=0}[o]}
  let x=N(a),y=N(b);if(I(x))return x;if(I(y))return y;
  if(o=='/')return y==0?'#DIV/0!':x/y;
  if(o=='^'){if(x==0)return y==0?'#NUM!':y<0?'#DIV/0!':0;let z=x**y;return z!=z?'#NUM!':z}
  return o=='+'?x+y:o=='-'?x-y:x*y;
};
let S,FL;
const W=s=>{S=[];FL=[];for(let l of s.split('\n')){if(!l)continue;let[ref,x]=l.split('\t'),[c,r]=RC(ref),f=x[0]=='=';let d={c,r,k:ref,f};if(f){d.a=PF(x.slice(1));FL.push(d)}else d.v=x[0]=="'"?x.slice(1):x=='TRUE'?true:x=='FALSE'?false:+x==x?+x:x;S[r*32+c]=d}};
const V=(c,r)=>{let x=S[r*32+c];if(!x)return null;if(x.v!==undefined||!x.f)return x.v;if(x.b)throw 0;x.b=1;try{x.v=x.a()}catch{x.v='#CIRC!'}x.b=0;return x.v};
const C=t=>{let o=[];for(let r=t[1];r<=t[3];r++)for(let c=t[0];c<=t[2];c++)o.push(V(c,r));return o};
const HN=f=>{let v=N(f());return I(v)?v:v|0};
const GK=a=>{let v=a[0]();return I(v)?v:v==null?'#N/A':v};
const SD=(a,l)=>{let t=T(a[0]());if(I(t))return t;let n=a.length==2?HN(a[1]):1;if(I(n))return n;if(n<0)return'#VALUE!';return l?t.slice(0,n):n==0?'':t.slice(-n)};
const PD=(a,k)=>{let n=N(a[0]());if(I(n))return n;n=Math.floor(n);if(n<61||n>2958465)return'#NUM!';let t=new Date((n-25569)*864e5);return k==0?t.getUTCFullYear():k==1?t.getUTCMonth()+1:t.getUTCDate()};
const A4=(a,k)=>{let s=0,n=0,mn=1/0,mx=-1/0;const g=v=>{s+=v;n++;mn=v<mn?v:mn;mx=v>mx?v:mx};for(let t of a){let u=t.r;for(let v of u?C(u):[N(t())]){if(I(v))return v;if(typeof v=='number')g(v)}}return k==0?s:k==1?n?s/n:'#DIV/0!':k==2?n?mn:0:n?mx:0};
const FN={
  SUM:a=>A4(a,0),
  AVERAGE:a=>A4(a,1),
  MIN:a=>A4(a,2),
  MAX:a=>A4(a,3),
  COUNT:a=>{let n=0;for(let t of a){let u=t.r;for(let v of u?C(u):[t()])if(typeof v=='number'||!u&&(typeof v=='boolean'||typeof v=='string'&&NT.test(v)))n++}return n},
  IF:a=>{let c=U(a[0]());return I(c)?c:c?a[1]():a[2]()},
  VLOOKUP:a=>{let v=GK(a);if(I(v))return v;let t=a[1].r,c=HN(a[2]);if(I(c))return c;let ap=a.length==4?U(a[3]()):true;if(I(ap))return ap;if(c<1||c>t[2]-t[0]+1)return c<1?'#VALUE!':'#REF!';let k=L(v,C([t[0],t[1],t[0],t[3]]),+ap);return k<0?'#N/A':V(t[0]+c-1,t[1]+k)},
  INDEX:a=>{let t=a[0].r,r=HN(a[1]);if(I(r))return r;let c=1;if(a.length==3){c=HN(a[2]);if(I(c))return c}else if(t[1]==t[3]){c=r;r=1}let g=r<1||c<1?'#VALUE!':r>t[3]-t[1]+1||c>t[2]-t[0]+1?'#REF!':0;if(g)return g;return V(t[0]+c-1,t[1]+r-1)},
  MATCH:a=>{let v=GK(a);if(I(v))return v;let t=a[1].r,ty=1;if(a.length==3){ty=HN(a[2]);if(I(ty))return ty}let k=L(v,C(t),ty);return k<0?'#N/A':k+1},
  CONCAT:a=>{let s='';for(let t of a){let u=t.r;for(let v of u?C(u):[t()]){let x=T(v);if(I(x))return x;s+=x}}return s},
  LEFT:a=>SD(a,true),
  RIGHT:a=>SD(a,false),
  LEN:a=>{let t=T(a[0]());return I(t)?t:t.length},
  DATE:a=>{let p=a.map(HN),e2=p.find(I);if(e2)return e2;if(p[0]<1900||p[0]>9999)return'#NUM!';let s=Date.UTC(p[0],p[1]-1,p[2])/864e5+25569;if(s<61||s>2958465)return'#NUM!';return s},
  YEAR:a=>PD(a,0),
  MONTH:a=>PD(a,1),
  DAY:a=>PD(a,2)
};
const SV=v=>I(v)?v:typeof v=='boolean'?v?'TRUE':'FALSE':typeof v=='string'?'"'+v+'"':''+(v||0);
const AW=s=>{W(s);return FL.map(d=>d.k+'\t'+SV(V(d.c,d.r))+'\n').join('')};
for(let d of F.readdirSync(I0)){let o=`${O0}/${d}`;F.mkdirSync(o,{recursive:true});F.writeFileSync(o+'/values.txt',AW(F.readFileSync(`${I0}/${d}/workbook.txt`,'utf8')))}
