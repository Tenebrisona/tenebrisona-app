/**
 * How each bout looks, drawn by the graphics chip of the phone: one program for each entry of the table, in its order.
 * They travel inside the page, which the player can read: no name of the table may be in them, not even in part.
 *
 * `p` is in CSS pixels, from the top left of the leaf. T: seconds. F: the finger (x, y, how present). H: the dial (x, y, radius).
 * N and W: the boxes of the name and of the words (left, top, right, bottom), where the drawing makes room.
 * P: the last touches (x, y, when, seed). A: a number that the script moves. M: what the finger drew.
 */
const COMMON = `precision highp float;
uniform float T,S,A;uniform vec2 R;uniform vec3 F,H;uniform vec4 N,W,P[6];uniform sampler2D M;
uniform vec3 cPage,cBone,cLamp,cRose,cBlood,cDeep,cNight,cBrass;
const float TAU=6.2831853;
float h1(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.7);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n*17.+3.7));}
float slope(vec2 i,vec2 f){float a=h1(i)*TAU;return dot(vec2(cos(a),sin(a)),f);}
float noise(vec2 p){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
return .5+.72*mix(mix(slope(i,f),slope(i+vec2(1,0),f-vec2(1,0)),u.x),mix(slope(i+vec2(0,1),f-vec2(0,1)),slope(i+vec2(1,1),f-vec2(1,1)),u.x),u.y);}
const mat2 TURN=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=TURN*p*2.03+7.3;a*=.5;}return v/.97;}
float fbm3(vec2 p){float v=0.,a=.57;for(int i=0;i<3;i++){v+=a*noise(p);p=TURN*p*2.03+7.3;a*=.5;}return v;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float limb(vec2 p,vec2 a,vec2 b,float ra,float rb){vec2 d=b-a;float k=clamp(dot(p-a,d)/dot(d,d),0.,1.);return length(p-a-d*k)-mix(ra,rb,k);}
float melt(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float inBox(vec2 p,vec4 b,float soft){vec2 d=max(b.xy-p,p-b.zw);return 1.-smoothstep(0.,soft,length(max(d,0.)));}
float words(vec2 p){return max(inBox(p,N,26.),inBox(p,W,30.));}
vec4 lay(vec4 low,vec4 top){return top+low*(1.-top.a);}
vec4 omen(vec2 p);
void main(){gl_FragColor=clamp(omen(vec2(gl_FragCoord.x/S,R.y-gl_FragCoord.y/S)),0.,1.);}
`

/** Fog on cold glass. The finger wipes it and the water runs; now and then a hand leans on the other side. */
const FOG = `
float palm(vec2 q){float d=limb(q,vec2(-4,14),vec2(5,-3),19.,20.);
d=melt(d,limb(q,vec2(-14,-14),vec2(-22,-50),6.5,5.),7.);d=melt(d,limb(q,vec2(-4,-18),vec2(-6,-62),7.,5.5),7.);
d=melt(d,limb(q,vec2(7,-17),vec2(11,-57),6.5,5.),7.);d=melt(d,limb(q,vec2(17,-10),vec2(27,-41),5.5,4.5),7.);
return melt(d,limb(q,vec2(-15,10),vec2(-41,-12),7.5,6.),7.);}
float wet(vec2 p){return 1.-texture2D(M,p/R).r;}
vec4 omen(vec2 p){
vec2 q=p/170.;float t=T*.045;
vec2 w=vec2(fbm3(q+t),fbm3(q*1.1+vec2(5.2,-t*1.4)));
float f=fbm(q*1.25+w*2.4+vec2(t*.8,-t));
float lane=floor(p.x/7.),run=h1(vec2(lane,3.)),mid=1.-abs(fract(p.x/7.)*2.-1.);
float drops=0.;if(run>.62){for(int i=1;i<5;i++)drops=max(drops,wet(p-vec2(0,float(i)*24.*run))*(1.-float(i)*.17));drops*=smoothstep(.25,.7,mid);}
float open=max(smoothstep(.2,.8,wet(p)+(f-.5)*.9),smoothstep(.4,.9,drops)*.85);
float turn=floor(T/9.),at=T-turn*9.;vec2 who=h2(vec2(turn,8.));
vec2 hand=vec2(R.x*(who.x>.5?.76:.24),H.y+H.z*(who.y*1.1-.35));
float side=who.x>.5?1.:-1.;
float d=palm((rot(side*-.22)*(p-hand))*vec2(side,1.)*.8);
float press=smoothstep(1.4,2.6,at)*(1.-smoothstep(5.,8.6,at));
float mark=press*smoothstep(5.,-4.,d+(noise(p/9.)-.5)*5.)*(.45+.75*fbm3(p/13.+4.));
float halo=press*exp(-max(d,0.)/16.)*(1.-mark);
float low=mix(1.,.34,smoothstep(H.y+H.z*.92,H.y+H.z*1.3,p.y+(f-.5)*60.));
float thick=clamp(.74+.85*(f-.36),0.,1.)*smoothstep(0.,1.,T/3.2-1.1*f+.35);
thick=mix(thick,1.,halo*.5);
float a=thick*low*(1.-open)*(1.-.8*inBox(p,W,34.));
vec3 lit=mix(cPage*.74,mix(cPage,vec3(1),.5),smoothstep(.28,.74,f+w.x*.18-.06));
lit=mix(lit,vec3(1),halo*.4);
lit=mix(lit,cBlood*.55+cPage*.2,mark*.72);
float rim=open*(1.-open)*4.*low;
lit=mix(lit,cPage*.5,rim*.45);a=max(a,rim*.3);
return vec4(lit*a,a);}`

/** The page is skin. It has veins, it beats from the dial, and something crawls under it towards the finger. */
const SKIN = `
float crawl(vec2 p){float v=0.;
for(int i=0;i<3;i++){float k=float(i),s=T*(.32+.07*k)+k*2.4;
for(int j=0;j<5;j++){float b=s-float(j)*.075;
vec2 c=vec2(R.x*(.5+.44*sin(b*1.3+k)),R.y*(.5+.45*sin(b*.83+k*1.9)));
vec2 e=p-c;v=max(v,exp(-dot(e,e)/(150.-float(j)*18.)));}}
return v;}
float vein(vec2 q,float beat){
float a=1.-abs(2.*noise(q*1.15)-1.),b=1.-abs(2.*noise(q*2.5+4.)-1.),c=1.-abs(2.*noise(q*5.1+1.7)-1.);
return max(smoothstep(.88-.05*beat,1.,a),max(.62*smoothstep(.86-.03*beat,1.,b),.3*smoothstep(.84,1.,c)));}
float tall(vec2 p,vec2 bend,float beat){vec2 e=p-F.xy;
return vein(p/118.+bend,beat)*(7.+4.*beat)+crawl(p)*15.+fbm3(p/30.)*9.+noise(p/3.2)*.7+F.z*16.*exp(-dot(e,e)/1500.);}
vec4 omen(vec2 p){
float far=length(p-H.xy),beat=pow(max(0.,sin(T*5.2-far*.013)),7.)+.55*pow(max(0.,sin(T*5.2-far*.013-.95)),7.);
vec2 bend=1.15*vec2(fbm3(p/107.),fbm3(p/107.+9.2));
float h=tall(p,bend,beat);
vec3 n=normalize(vec3(h-tall(p+vec2(1.6,0),bend,beat),h-tall(p+vec2(0,1.6),bend,beat),2.3));
float v=vein(p/118.+bend,beat),worm=crawl(p),tone=fbm3(p/90.+3.);
vec3 skin=mix(cDeep*1.5,mix(cBlood,cRose,.34)*.72,.22+.62*tone);
skin=mix(skin,cBrass*.36,smoothstep(.55,.8,fbm3(p/60.+20.))*.35);
skin=mix(skin,mix(cBlood*1.25,vec3(.1,.04,.12),.42),v*(.82-.25*beat));
skin+=cBlood*.55*beat*(.25+v);
skin=mix(skin,cRose*.42,worm*.35);
float light=max(0.,dot(n,normalize(vec3(-.5,-.68,.62))));
vec3 c=skin*(.28+1.05*light);
c+=cRose*.42*pow(max(0.,dot(n,normalize(vec3(-.32,-.5,1.)))),38.);
vec2 e=min(p,R-p);float edge=min(e.x,e.y)/(R.x*.5);
float grown=smoothstep(0.,.22,T*.34-edge+(tone-.5)*.7);
c+=cRose*.3*grown*(1.-grown)*4.;
c*=mix(1.,.36,words(p));c*=1.-.5*smoothstep(1.15,.2,far/H.z);
return vec4(c,1.)*grown;}`

/** Something claws the page from the other side: torn lips, wet flesh below, and blood that runs. */
const CLAWS = `
vec4 omen(vec2 p){
float mist=fbm(p/110.+vec2(0,T*.06)),hit=0.;vec2 e=min(p,R-p);
vec4 o=vec4(0);
float jag=(noise(p/4.5)-.5)*2.6+(noise(p/14.)-.5)*7.;
for(int g=0;g<6;g++){vec4 s=P[g];if(s.w<=0.)continue;
float age=T-s.z,live=1.-smoothstep(13.,17.,age);if(live<=0.)continue;
hit=max(hit,exp(-age*3.2));
vec2 far=p-s.xy;
if(abs(far.x)<190.&&far.y>-190.&&far.y<390.){
float an=(s.w-.5)*1.7,size=R.x*(.62+.2*fract(s.w*7.3));vec2 q=rot(an)*far;
for(int i=0;i<4;i++){float k=float(i),sh=(k-1.5)*(R.x*.066),ln=size*(i==1?1.:i==2?.93:i==0?.72:.62);
float a=q.y/ln+.5,open=smoothstep(0.,.13,age-k*.018);
float bow=sin(clamp(a,0.,1.)*3.1416),cx=sh+bow*(8.+9.*sin(s.w*40.+k*2.));
float w=(3.+R.x*.034*(i==1||i==2?1.:.75))*pow(bow,.62)*step(a,open);
float x=q.x-cx,d=abs(x)-w+jag*.55*smoothstep(0.,6.,w);
if(a>0.&&a<1.&&w>.5){
float lip=smoothstep(9.,0.,d)*step(0.,d);
float up=smoothstep(-7.,7.,-x);
vec3 pc=mix(cDeep*.9,mix(cPage*2.+cBlood*.4,cRose,.22),up*(.25+.6*fbm3(p/7.)));
o=lay(o,vec4(pc,1.)*lip*live*.86);
float in1=smoothstep(.8,-.8,d),nx=clamp(x/max(w,1.),-1.,1.);
float meat=noise(vec2(x/2.6+k*9.,q.y/19.)),deep=smoothstep(.75,.05,abs(nx+.12));
vec3 fc=mix(cBlood*1.75+cRose*.1,cDeep*.45,deep*.86)*(.62+.75*meat);
fc*=mix(.35,1.15,smoothstep(-1.,-.15,nx));
fc+=cRose*.75*pow(max(0.,1.-abs(nx-.62)*3.4),3.)*smoothstep(.45,.8,noise(vec2(x/4.,q.y/7.+T*.35)));
o=lay(o,vec4(fc,1.)*in1*live);}
for(int j=0;j<2;j++){float r=fract(s.w*(31.+k*7.)+float(j)*.47),b=.36+.5*r;if(b>open)continue;
vec2 m=vec2(sh+sin(b*3.1416)*(8.+9.*sin(s.w*40.+k*2.)),(b-.5)*ln);vec2 z=s.xy+m*rot(an);
float fall=(40.+150.*fract(r*9.1))*(1.-exp(-max(0.,age-.35)*(.16+.3*r)));
float dx=p.x-z.x-sin((p.y-z.y)*.05+r*9.)*1.6,dy=p.y-z.y,wd=1.3+1.7*fract(r*5.3);
float dr=dy>0.&&dy<fall?abs(dx)-wd*(.7+.3*dy/fall):9.;dr=min(dr,length(vec2(dx,(dy-fall)*.72))-wd*1.75);
float on=smoothstep(.8,-.6,dr);
vec3 bc=cBlood*(1.15-.4*smoothstep(-1.,1.,dx/wd))+cRose*.7*smoothstep(1.,0.,length(vec2(dx+wd*.5,(dy-fall)*.5+1.))/1.3);
o=lay(o,vec4(bc,1.)*on*live*step(.35,age));}}
vec2 cell=floor(p/9.),sp=h2(cell+floor(s.w*91.));
float blot=length(p-(cell+.25+.5*sp)*9.)-4.2*sp.y*sp.y;
o=lay(o,vec4(cBlood*1.1,1.)*smoothstep(.7,-.5,blot)*step(sp.x,.42*(1.-length(far)/170.))*live*smoothstep(.05,.12,age));}}
float haze=smoothstep(R.x*.42,0.,min(e.x,e.y))*(.35+.75*mist)*(.62+.3*sin(T*2.1))+hit*.5*(.4+mist);
vec4 air=vec4(cBlood*(.95+.4*hit),1.)*clamp(haze,0.,.92);
o*=1.-.42*words(p);
return lay(air,o);}`

/** Eyes open in the page, and one takes the whole dial. They follow the finger; the one under it shuts. */
const EYES = `
vec4 eye(vec2 q,float lid,vec2 gaze,float seed,float big){
float ax=abs(q.x);if(ax>1.35||abs(q.y)>1.1)return vec4(0);
float bow=max(0.,1.-q.x*q.x),top=-.66*lid*pow(bow,.72)-.02,bot=.5*lid*pow(bow,.85)+.02;
float d=ax<1.?max(top-q.y,q.y-bot):length(vec2(ax-1.,q.y))+.02;
float fold=exp(-abs(d-.17-.05*noise(q*5.+seed))*26.)*step(q.y,.1),pouch=exp(-abs(d-.2)*13.)*step(0.,q.y);
float around=smoothstep(.46,0.,d);
vec3 c=mix(cDeep*.7,cRose*.3+cBlood*.3,.35+.5*noise(q*7.+seed))*(1.-.75*fold)*(1.-.35*pouch);
c+=cRose*.26*exp(-abs(d-.045)*42.);
vec4 o=vec4(c,1.)*around*.9;
float in1=smoothstep(.015,-.015,d);if(in1<=0.)return o;
vec2 g=q-gaze;float r=length(g),an=atan(g.y,g.x),ir=big>.5?.62:.43;
float red=smoothstep(.9,1.,1.-abs(2.*noise(vec2(an*5.+seed,r*3.4+noise(q*9.)))-1.))*smoothstep(ir,1.05,r);
vec3 w=mix(cBone*1.06,cRose*.72,smoothstep(.45,1.05,length(q))*.8);
w=mix(w,cBlood*1.5,red*.75)*(1.05-.5*dot(q,q));
float fib=noise(vec2(an*11.+seed,r*5.))*.6+noise(vec2(an*29.,r*9.+seed))*.4;
vec3 ic=mix(cLamp*1.12,cBrass*.55,smoothstep(ir*.42,ir,r+(fib-.5)*.16));
ic*=.5+.95*fib;ic=mix(ic,cBlood*1.2,smoothstep(.55,.75,fib)*smoothstep(ir*.55,ir,r)*.45);
ic*=1.-.9*smoothstep(ir*.8,ir,r);ic*=.75+.5*smoothstep(-.3,.4,g.y);
float pr=big>.5?.36+.035*sin(T*1.1):0.;
float pd=big>.5?r-pr:length(vec2(g.x*(4.6-1.6*sin(T*.7+seed)),g.y))-ir*.86;
ic=mix(ic,cNight*.25,smoothstep(.02,-.02,pd));
w=mix(w,ic,smoothstep(.012,-.012,r-ir));
w*=mix(.22,1.,smoothstep(0.,.3,q.y-top));w*=mix(.6,1.,smoothstep(0.,.1,bot-q.y));
if(big<.5)w+=vec3(1)*.95*smoothstep(.085,.03,length(q-gaze*.55-vec2(-.13,-.17)))+vec3(1)*.3*smoothstep(.05,.02,length(q-gaze*.55-vec2(.14,.13)));
else w+=vec3(1)*.3*smoothstep(.13,.04,length((q-vec2(-.33,-.35))*vec2(1.,1.5)));
w+=cRose*.5*exp(-abs(bot-.025-q.y)*60.);
return lay(o,vec4(w,1.)*in1);}
float blink(float s,float when){float k=fract((T+s*20.)/(3.2+4.*s))*(3.2+4.*s);float o=smoothstep(when,when+.35,T);
return o*(1.-smoothstep(0.,.07,k)*(1.-smoothstep(.1,.24,k)));}
vec4 omen(vec2 p){
float C=R.x/4.4;vec2 g=p/C;g.x+=.5*mod(floor(g.y),2.);vec2 id=floor(g),s=h2(id+3.);
vec2 c=(id+.5+(s-.5)*.42)*C;c.x-=.5*mod(id.y,2.)*C;
float size=C*(.2+.19*s.x*s.y+.05);vec2 q=rot((s.x-.5)*1.1)*(p-c)/size;
vec4 o=vec4(cNight,1.)*.25*fbm3(p/60.);
float room=length(c-H.xy)-H.z*1.12-size,talk=max(inBox(c,vec4(W.x-size*.7,W.y-size*.5,W.z+size*.7,W.w+size*.5),1.),inBox(c,vec4(N.x-size*.6,N.y-size*.4,N.z+size*.6,N.w+size*.4),1.));
vec2 to=F.xy-c;float near=F.z*smoothstep(size*1.7,size*.9,length(to));
vec2 gaze=normalize(to+.01)*vec2(.36,.2)*smoothstep(0.,90.,length(to));
gaze=rot((s.x-.5)*1.1)*gaze+(h2(vec2(floor(T*7.),s.x*99.))-.5)*.02;
if(room>0.&&talk<.5&&s.x<.86)o=lay(o,eye(q,blink(s.y,.3+5.5*s.x)*(1.-near),gaze,s.x*40.,0.)*vec4(.8,.8,.8,.96));
to=F.xy-H.xy;
vec4 big=eye((p-H.xy)/(H.z*1.4),blink(.31,0.),normalize(to+.01)*vec2(.1,.05)*smoothstep(0.,120.,length(to)),7.,1.);
o=lay(o,big*vec4(.62,.62,.62,.94));
return o;}`

/** Somebody stands in the smoke with the light behind. The light fails, and they are closer. Their face is the dial. */
const SHADE = `
float body(vec2 q){float d=length(q*vec2(1.12,.88))-1.;
d=melt(d,limb(q,vec2(0,.7),vec2(0,1.5),.5,.6),.3);
d=melt(d,limb(q,vec2(-1.5,1.98),vec2(1.5,1.98),.5,.5),.7);
d=melt(d,limb(q,vec2(-1.72,2.1),vec2(-2.3,6.4),.4,.27),.2);d=melt(d,limb(q,vec2(1.72,2.1),vec2(2.3,6.4),.4,.27),.2);
d=melt(d,limb(q,vec2(0,2.8),vec2(0,6.),1.32,.98),.3);
return melt(d,min(limb(q,vec2(-.55,6.),vec2(-.72,13.),.62,.42),limb(q,vec2(.55,6.),vec2(.72,13.),.62,.42)),.25);}
vec4 omen(vec2 p){
float LAP=6.5,n=floor(T/LAP),at=T-n*LAP,k=min(n,4.)/4.;
float lamp=1.-.86*smoothstep(LAP-.75,LAP-.7,at)*step(.3,fract(at*7.3));lamp*=1.-smoothstep(LAP-.28,LAP-.22,at);lamp*=smoothstep(0.,.4,at+step(.5,n)*0.);
lamp*=.93+.07*sin(T*9.)*sin(T*5.3);
vec2 blow=p-F.xy;float gust=F.z*exp(-dot(blow,blow)/7000.);
vec2 q0=p-normalize(blow+.01)*gust*46.;
vec2 q=q0/150.;vec2 w=vec2(fbm3(q+vec2(T*.05,-T*.09)),fbm3(q+vec2(4.,-T*.07)));
float smoke=fbm(q*1.2+w*2.1+vec2(0,-T*.06));
float s=H.z*mix(.34,.86,k);
vec2 b=(q0-H.xy-vec2(sin(T*.6)*s*.05,0))/s;b=rot(sin(T*.37)*.05*smoothstep(1.5,0.,b.y))*b;
float d=body(b)+(smoke-.5)*(.34+2.4*gust)+(noise(b*7.+T*.4)-.5)*.09+gust*1.3;
float far=length((p-H.xy-vec2(0,H.z*.5))/vec2(1.,1.5));
float glow=exp(-far*far/(R.x*R.x*.42))*(.6+.75*smoothstep(.3,.72,smoke));
vec3 air=mix(cBrass*.42,cLamp*1.02,glow)*glow*lamp;
float rays=noise(vec2(atan(p.x-H.x,p.y-H.y+H.z*1.6)*9.,T*.12));air*=.72+.5*rays;
float man=smoothstep(.09,-.1,d);
vec3 dark=cNight*.5+cBrass*.1*smoke*smoothstep(1.,7.,b.y)*lamp;
dark+=cLamp*lamp*.5*exp(-abs(d+.03)*13.)*(.4+.8*smoke);
vec3 c=mix(air,dark,man);
vec2 z=vec2(abs(b.x)-.37,b.y+.38);
c+=cBone*man*smoothstep(.25,1.,k)*(.8*smoothstep(.055,.02,length(z*vec2(.8,1.3)))+.22*exp(-dot(z,z)*42.))*step(.12,fract(T/4.7));
c=mix(c,cNight*.6,(1.-man)*(1.-lamp)*.5);
for(int i=0;i<2;i++){float L=float(i),G=30.+17.*L;vec2 m=p+vec2(sin(T*.3+L)*16.,-T*(5.+4.*L))+gust*60.;vec2 id=floor(m/G),h=h2(id+L*50.);
c+=cLamp*lamp*glow*.95*smoothstep(1.5+L*.6,.2,length(m-(id+.15+.7*h)*G))*(.5+.5*sin(T*2.+h.x*30.));}
c*=1.-.45*words(p)*(1.-man);
return vec4(c,1.)*smoothstep(0.,1.4,T);}`

/** Eyelids of flesh, with lashes. A touch keeps them open, but not for long. `A` is how open they are. */
const LIDS = `
float hairs(float x,float y,float way,float tall){float v=0.;float side=(x-R.x*.5)/(R.x*.5);
for(int i=-4;i<=4;i++){float id=floor(x/8.)+float(i),h=h1(vec2(id,way+5.)),l=tall*(.55+.6*h);
if(y<0.||y>l)continue;float k=y/l,cx=(id+.5+(h-.5)*.7)*8.+((id*8.-R.x*.5)/(R.x*.5)*.62+(h-.5)*.35)*y*(.35+.65*k);
v=max(v,smoothstep(1.,-.6,abs(x-cx)-2.1*(1.-k)));}return v;}
vec4 omen(vec2 p){
float x=(p.x-R.x*.5)/(R.x*.5),seam=R.y*.47+34.*(1.-x*x),gap=A*R.y*.66*(1.-.42*x*x);
float up=p.y-(seam-gap),low=(seam+gap*.92)-p.y,d=min(up,low),night=1.-A;
float isUp=step(up,low);
vec4 o=vec4(cNight*.4,1.)*clamp(night*.36+exp(-max(d,0.)/52.)*.72,0.,1.);
float warm=noise(vec2(T*.5,2.))*.4+.6;
float hair=max(hairs(p.x,up,1.,46.),hairs(p.x,low,2.,25.));
o=lay(o,vec4(cNight*.35,1.)*hair*.96);
float in1=smoothstep(1.,-1.,d);
if(in1>0.){float dep=-d;vec2 q=vec2(p.x,p.y+(isUp>.5?gap:-gap));
vec2 v=q/70.;v+=.7*vec2(fbm3(v),fbm3(v+7.));
float vein=smoothstep(.87,1.,1.-abs(2.*noise(v*1.2)-1.))+.5*smoothstep(.88,1.,1.-abs(2.*noise(v*2.7+3.)-1.));
float creases=noise(vec2(q.x/90.,dep/7.+2.*noise(q/40.)));
vec3 c=mix(cBlood*.5,cBlood*1.05+cRose*.1,fbm3(q/80.)*.9)*(.34+.5*creases*exp(-dep/110.)+.62*exp(-dep/60.));
c*=warm;c=mix(c,cDeep*.5,vein*.5);
c+=cLamp*.2*exp(-dep/26.)*A;
c+=cRose*.62*exp(-abs(dep-4.)/2.6)*(.55+.45*noise(vec2(p.x/7.,3.)));
float shut=smoothstep(.16,.0,A);vec2 z=(p-R*vec2(.5,.46))/R.x;
float ring=sin(length(z+.12*vec2(sin(T*.7),cos(T*.9)))*34.-T*3.+6.*fbm3(z*3.+T*.2));
c+=shut*(cLamp*.17*smoothstep(.55,1.,ring)+cRose*.12*smoothstep(.62,.8,fbm3(z*7.-T*.3)));
o=lay(o,vec4(c,1.)*in1);}
return o;}`

/** A hotel corridor with no end. The lamps fail one by one, some doors are open, and the finger only turns the head. */
const HALL = `
vec4 omen(vec2 p){
float gone=T*2.1+.25*sin(T*1.3),step1=gone*2.9;
vec2 v=F.xy+vec2(sin(step1*.5)*7.,abs(sin(step1*.5))*-9.);
vec2 r=rot(sin(step1*.5)*.022+sin(T*.4)*.03)*(p-v)/(R.x*.56);
r*=1.+.05*sin(T*.8+length(r)*2.);
float zw=1./max(abs(r.x),.0001),zf=(r.y<0.?1.32:1.)/max(abs(r.y),.0001),z=min(zw,zf);
float Z=z+gone,LAP=2.3,k=floor(Z/LAP),u=Z-k*LAP-LAP*.5;
vec2 h=h2(vec2(mod(k,97.),r.x>0.?4.:9.));vec3 c;float shine=0.;
if(zw<zf){float Y=r.y*z;
float stripe=smoothstep(.35,.5,abs(fract(Z*4.)-.5));
vec2 m=vec2(fract(Z*4.)-.5,fract(Y*4.+.5*floor(Z*4.))-.5);
float motif=smoothstep(.05,.0,abs(length(m*vec2(1.,.8))-.2-.07*cos(atan(m.y,m.x)*4.)));
c=mix(cBrass*.34,cBlood*.6,.55)*(.7+.4*stripe)+cBrass*.3*motif;
c*=.62+.6*fbm3(vec2(Z*1.7,Y*1.1));
if(Y>.38){c=mix(cBrass*.3,cDeep,.35)*(.7+.5*noise(vec2(Z*3.,Y*26.)));c*=1.-.6*smoothstep(.03,.0,abs(fract(Z*2.2)-.5)-.44);}
c=mix(c,cBrass*.62,smoothstep(.03,.015,abs(Y-.38)));
float door=max(abs(u)-.4,-.52-Y);
if(door<.09){c=cBrass*.5*(.7+.5*noise(vec2(u*40.,Y*4.)))*(1.-.5*smoothstep(.02,.0,door));
if(door<0.){
if(h.x<.34){c=cNight*.2;float gl=smoothstep(.02,.008,length(vec2(abs(u)-.05,Y+.12+.1*h.y)));c+=cLamp*gl*step(.3,fract(T*.31+h.y));c+=cLamp*.16*smoothstep(-.4,.4,u)*smoothstep(.6,1.,h.y);}
else{vec2 pn=abs(vec2(u,abs(Y-.2)-.33))-vec2(.24,.22);float e=max(pn.x,pn.y);
c=mix(cBrass*.42,cBlood*.5,.35)*(.62+.6*noise(vec2(u*34.,Y*3.+k)));c*=1.-.62*smoothstep(.035,.0,abs(e));c+=cBrass*.2*smoothstep(.03,.0,abs(e+.03));
c+=cLamp*.9*smoothstep(.028,.012,length(vec2(u-.31,Y-.27)));
shine=smoothstep(.95,1.,Y)*step(.62,h.y)*1.6;}}}
}else if(r.y>0.){float X=r.x*z;
c=mix(cBrass*.26,cDeep,.3)*(.6+.6*noise(vec2(X*16.,Z*1.4)));c*=1.-.6*smoothstep(.06,.0,abs(fract(X*5.)-.5)-.45);
float rug=smoothstep(.56,.53,abs(X));vec2 m=abs(fract(vec2(X*2.7+.5,Z*1.6))-.5);
vec3 rc=mix(cBlood*1.05,cBrass*.5,clamp(smoothstep(.05,.02,abs(m.x+m.y-.34))+smoothstep(.03,.015,abs(abs(X)-.48)),0.,1.));
c=mix(c,rc*(.7+.45*noise(vec2(X,Z)*30.)),rug);
}else{float X=r.x*z;c=mix(cBrass*.3,cDeep,.35)*(.6+.5*fbm3(vec2(X*3.,Z*2.)));
shine=smoothstep(.25,.12,length(vec2(X,u)))*1.7;c*=1.-.5*smoothstep(.02,.0,abs(abs(X)-.7));}
float dies=h1(vec2(mod(k,89.),2.)),ahead=k*LAP+LAP*.5-gone;
float on=step(.24,dies)*(dies>.68?step(.35,fract(sin(floor(T*13.)+k)*43.7)):1.)*smoothstep(-.2,1.1,ahead);
float pool=on*exp(-u*u*2.2)*2.5+.36;
c=c*pool*(cLamp*1.5+.15)+shine*cLamp*(on*step(r.y,0.)+step(0.,r.y));
c*=exp(-z*.2)*1.5;c=mix(c,cNight*.4,smoothstep(4.5,13.,z));
vec2 e=(p-v-vec2(0,6.))/vec2(40.,54.);float end=max(abs(e.x),abs(e.y));
c+=cLamp*(.8*smoothstep(.05,.0,abs(end-1.))+.34*exp(-max(end-1.,0.)*4.)*step(1.,end)*(.8+.2*sin(T*13.)*sin(T*5.)));
c*=mix(1.,.42,words(p));
return vec4(c,1.)*smoothstep(0.,1.,T);}`

/** Mouths. The dial is the widest, and the number is in its throat. They all laugh at the same time. */
const MOUTHS = `
vec4 mouth(vec2 q,float gape,float seed){
float ax=abs(q.x);if(ax>1.3||q.y<-1.35||q.y>1.35)return vec4(0);
float bow=sqrt(max(0.,1.-q.x*q.x)),base=-.34*q.x*q.x+.1;
float top=base-gape*.62*bow-.015,bot=base+gape*.88*bow+.015;
float d=ax<1.?max(top-q.y,q.y-bot):length(vec2(ax-1.,q.y-base));
float lips=.15*(.55+.45*bow),crack=noise(vec2(q.x*24.+seed,q.y*3.));
float round1=clamp(d/lips,0.,1.),shade=sin(round1*3.1416);
vec3 lc=mix(cBlood*.85,cRose*.72,shade*.75)*(.55+.6*crack);
lc+=cRose*.5*pow(shade,8.)*step(q.y,base)*(.4+.6*crack);
vec4 o=vec4(cNight*.4,1.)*.7*smoothstep(lips+.22,lips,d);
o=lay(o,vec4(lc,1.)*smoothstep(lips+.02,lips-.02,d));
float in1=smoothstep(.012,-.012,d);if(in1<=0.)return o;
float depth=clamp(min(q.y-top,bot-q.y)/max(.05,gape*.7),0.,1.);
vec3 c=mix(cBlood*.95,cNight*.25,smoothstep(0.,.42,depth));
float tongue=length((q-vec2(0,bot+.02))*vec2(1.15,1.7/max(.3,gape)))-.52;
c=mix(c,mix(cBlood*1.1,cRose*.5,.35)*(.6+.5*noise(q*17.))*(1.-.7*smoothstep(-.02,.0,-abs(q.x)+.02)),smoothstep(.02,-.05,tongue)*.9);
float a=asin(clamp(q.x,-1.,1.));
for(int i=0;i<2;i++){float low=float(i),wide=low>.5?.185:.225,g=a/wide+(low>.5?.0:.5),id=floor(g),f=fract(g)-.5,h=h1(vec2(id,seed+low*9.));
float mid1=abs(id+.5-(low>.5?0.:.5)),fang=low<.5&&mid1>1.9&&mid1<3.1?1.35:1.;
float l=(low>.5?.2:.28)*(.82+.3*h)*fang*(.45+.55*bow)*min(1.,.45+gape),y=low>.5?bot-q.y:q.y-top;
float gum=.075*bow+.02,edge=l*(1.-pow(abs(f)*2.05,fang>1.?1.5:4.)*.62);
vec3 gc=mix(cRose*.62,cBlood*1.4,.45)*(.7+.5*noise(q*12.));
c=mix(c,gc,smoothstep(.012,-.012,y-gum-.035*(1.-4.*f*f)*-1.-.03));
float tooth=smoothstep(.014,-.014,y-edge)*smoothstep(.49,.44,abs(f))*smoothstep(gum-.02,gum+.012,y+.05*(1.-4.*f*f));
vec3 tc=mix(cBone*1.12,cBrass*.8,smoothstep(l*.75,gum,y)*.75+.25*h*noise(vec2(f*6.,y*30.+id)));
tc*=.58+.5*(1.-4.*f*f);tc+=.3*smoothstep(.13,.04,length(vec2(f+.16,(y-l*.5)*1.6)));
tc*=mix(.45,1.,smoothstep(0.,.13,y))*(.62+.38*bow);
c=mix(c,tc,tooth);}
return lay(o,vec4(c,1.)*in1);}
vec4 omen(vec2 p){
float fit=smoothstep(-.25,.6,sin(T*1.15)),C=R.x/2.9;
vec4 o=vec4(cBlood*.5,1.)*.4*fbm3(p/70.+T*.1);
vec2 g=vec2(p.x/C,p.y/(C*.72));g.x+=.5*mod(floor(g.y),2.);vec2 id=floor(g),s=h2(id+11.);
float lap=5.+4.*s.x,turn=floor(T/lap+s.y),in1=fract(T/lap+s.y);vec2 z=h2(id+turn*3.1);
vec2 c=(id+.5+(z-.5)*.26)*vec2(C,C*.72);c.x-=.5*mod(id.y,2.)*C;
float size=C*(.25+.16*z.y),show=smoothstep(.04,.12,in1)*(1.-smoothstep(.88,.96,in1))*smoothstep(.2,1.4,T-2.*s.x);
float ha=abs(sin(T*(8.5+3.*s.x)+s.y*6.))*fit;
float room=length((c-H.xy)*vec2(.86,1.))-H.z-size*.72;
float talk=max(inBox(c,vec4(W.x-size*.5,W.y-size*.55,W.z+size*.5,W.w+size*.55),1.),inBox(c,vec4(N.x-size*.4,N.y-size*.6,N.z+size*.4,N.w+size*.6),1.));
if(room>0.&&talk<.5&&s.x<.9)o=lay(o,mouth(rot((z.x-.5)*.9)*(p-c-vec2(0,-5.*ha))/size,(.12+.6*ha+.1*z.x)*show,s.x*50.)*smoothstep(0.,.3,show));
for(int i=0;i<6;i++){vec4 b=P[i];float age=T-b.z;if(b.w<=0.||age>5.)continue;
float k=smoothstep(0.,.25,age)*(1.-smoothstep(4.4,5.,age));
o=lay(o,mouth(rot((b.w-.5)*.8)*(p-b.xy)/(44.+26.*b.w),(.2+.65*abs(sin(T*10.+b.w*9.)))*k,b.w*70.)*k);}
float big=.86+.12*abs(sin(T*9.2))*fit;
vec4 m=mouth((p-H.xy-vec2(0,-H.z*.02))/(H.z*1.2),big*smoothstep(0.,.9,T),3.);
return lay(o,m*vec4(.8,.8,.8,1.));}`

/** One lamp, and hands of shadow around its light. They come closer while it dies, and run from the finger that carries it. */
const HANDS = `
vec4 omen(vec2 p){
float closing=smoothstep(1.,13.,T),flick=1.+.05*sin(T*11.)*sin(T*7.3)+.05*(noise(vec2(T*6.,1.))-.5);
vec2 to=p-F.xy;float far=length(to);
float reach=R.x*mix(1.05-.36*closing,.74,F.z)*flick;
float tex=.52+.72*fbm(p/62.)+.14*(noise(p/2.4)-.5);
float light=1./(1.+pow(far/(reach*.72),2.2));
float dust=fbm3(p/95.+vec2(T*.06,-T*.1));
vec3 c=mix(cLamp*.78,cLamp*vec3(.72,.42,.22),smoothstep(0.,reach,far))*tex*light*(.76+.45*dust);
c*=1.-.25*exp(-far*far/3200.);
float d=1e3,soft=3.;
for(int i=0;i<9;i++){float k=float(i),h=h1(vec2(k,5.)),around=(k+.3+.4*h)/9.*TAU+.12*sin(T*.21+k);
vec2 dir=vec2(cos(around),sin(around)*1.5),base=F.xy+dir*R.x*1.15;
vec2 aim=normalize(F.xy-base);float full=length(F.xy-base);
float want=mix(.36+.33*closing*(.75+.5*h),.33,F.z)+.035*sin(T*(.7+h)+k*2.);
vec2 c0=base+aim*full*want;float s=R.x*(.085+.035*h);
vec2 q=p-c0;q=vec2(dot(q,vec2(-aim.y,aim.x)),dot(q,aim))/s;q.x+=.18*sin(q.y*1.2+T*.8+k);if(h>.5)q.x=-q.x;
if(abs(q.x)>3.4||q.y>4.6)continue;
float m=limb(q,vec2(0,-9.),vec2(0,-.5),.95,.42);
m=melt(m,limb(q,vec2(-.28,-.1),vec2(.28,.1),.5,.5),.35);
for(int j=0;j<5;j++){float f=float(j),spread=(f-2.)*.34+.05*sin(T*1.1+f+k),curl=.24*sin(T*(1.2+.3*f)+k*1.7+f)-.1;
float l=j==4?.85:1.25-.16*abs(f-1.5);
vec2 a=vec2((f-2.)*.27,.3-(j==4?.45:0.)),u=vec2(sin(spread+(j==4?.5:0.)),cos(spread+(j==4?.5:0.)));
vec2 b=a+u*l,t=vec2(sin(spread*1.25+curl),cos(spread*1.25+curl)),e=b+t*l*.9,g=e+vec2(sin(spread+curl*2.2),cos(spread+curl*2.2))*l*.75;
float n=min(limb(q,a,b,.17,.15),min(limb(q,b,e,.165,.115),limb(q,e,g,.12,.015)));
m=melt(m,n,.13);}
d=min(d,m*s);}
soft=2.+.035*far;
float shade=smoothstep(soft,-soft*.6,d);
c=mix(c,cNight*.32,shade*.97);
c+=cLamp*.17*light*exp(-abs(d-1.5)/2.6)*(1.-shade);
c*=mix(1.,.66,words(p));
return vec4(c,1.)*smoothstep(0.,1.2,T);}`

/** One line of signs that winds without end, and never finishes. What the finger draws is drawn eight times. */
const SIGNS = `
float mark(vec2 q,float id){float d=9.;q+=.07*vec2(noise(q*3.+id),noise(q*3.+id+5.))-.035;
vec2 a=floor(h2(vec2(id,1.))*3.)-1.;
for(int i=0;i<4;i++){vec2 b=floor(h2(vec2(id,float(i)+2.))*3.)-1.;if(b==a)b=vec2(b.y,-b.x)+vec2(0,step(abs(b.x)+abs(b.y),.5));
d=min(d,limb(q,a*.29,b*.29,.022,.012));a=b;}
float k=h1(vec2(id,9.));if(k<.3)d=min(d,abs(length(q-(k<.15?0.:.14))-.25)-.017);else if(k<.45)d=min(d,length(q-vec2(.2,-.26))-.05);
return d;}
vec4 omen(vec2 p){
vec2 q=p-H.xy;float r=length(q)/H.z,a=atan(q.y,q.x);
float wob=.03*sin(a*3.+T*.5)+.02*sin(a*7.-T*.8);
const float NN=20.;float k=NN/TAU,u=a/TAU*NN,v=(log(max(r,.02))+wob)*k-T*.3-a/TAU;
float row=floor(v),col=floor(u),id=mod(col+NN*row+4000.,1024.);
vec2 cell=vec2(fract(u)-.5,fract(v)-.5);
float px=1.2/(H.z*r/k),m=mark(cell*1.06,id);
float ink=smoothstep(px,-px*.4,m-.012),aura=exp(-max(m,0.)*13.);
float wave=exp(-fract((id/1024.)*7.-T*.17)*11.),odd=step(.955,h1(vec2(id,floor(T*.6))));
float hot=max(wave,odd*(.6+.4*sin(T*17.)));
vec3 c=mix(cBone*.9,cLamp*1.3,hot);
float seen=smoothstep(.5,.92,r)*(1.-.5*smoothstep(1.4,3.,r));
float on=ink*(.78+.22*hot)*seen;
vec4 o=vec4(cDeep*1.3+cBrass*.13*fbm3(p/50.),1.)*.75*smoothstep(.2,1.4,r);
o=lay(o,vec4(c,1.)*on);o.rgb+=cLamp*aura*(hot*.5+.05)*seen;
float line=abs(fract(v)-.5);o.rgb+=cBrass*.22*smoothstep(.47,.5,line)*seen;
float w=TAU/8.,f=abs(mod(a+w*.5,w)-w*.5);
vec2 s=(H.xy+vec2(cos(f),sin(f))*r*H.z)/R;
if(s.x<1.&&s.y<1.){vec3 z=texture2D(M,s).rgb;float fuzz=0.;for(int i=0;i<6;i++){float e=float(i)*1.0472;fuzz+=texture2D(M,s+vec2(cos(e),sin(e))*5./R).r;}
float hole=smoothstep(.42,.75,r);
o=lay(o,vec4(mix(cBrass,cLamp*1.3,z.g),1.)*z.r*hole);o.rgb+=cLamp*(.035*fuzz+.1*fuzz*z.g)*hole;}
o*=mix(1.,.3,words(p));
return o*smoothstep(0.,1.6,T-r*.35);}`

export const OMEN_SHADERS: readonly string[] = [FOG, SKIN, CLAWS, EYES, SHADE, LIDS, HALL, MOUTHS, HANDS, SIGNS].map((source) => COMMON + source)
