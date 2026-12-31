/**
 * How each bout looks, drawn by the graphics chip of the phone: one program for each entry of the table, in its order.
 * They travel inside the page, which the player can read: no name of the table may be in them, not even in part.
 *
 * `p` is in CSS pixels, from the top left of the leaf. T: seconds. F: the finger (x, y, how present). H: the dial (x, y, radius).
 * N and W: the boxes of the name and of the words (left, top, right, bottom), where the drawing makes room.
 * P: the last touches (x, y, when, seed). I: a picture that comes with the page. A: a number that the script moves. M: what the finger drew.
 */
const COMMON = `precision highp float;
uniform float T,S,A;uniform vec2 R;uniform vec3 F,H;uniform vec4 N,W,P[6];uniform sampler2D M,I;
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
float a=thick*low*(1.-open)*(1.-.8*inBox(p,W,34.))*(1.-.6*inBox(p,N,26.));
vec3 lit=mix(cPage*.74,mix(cPage,vec3(1),.5),smoothstep(.28,.74,f+w.x*.18-.06));
lit=mix(lit,vec3(1),halo*.4);
lit=mix(lit,cBlood*.55+cPage*.2,mark*.72);
float rim=open*(1.-open)*4.*low;
lit=mix(lit,cPage*.5,rim*.45);a=max(a,rim*.3);
return vec4(lit*a,a);}`

/** All the nerves of a body, lit from the brain. The orders run along them, but one limb and then another goes dark, and moves by itself. In M: the nerves, and the body. `A`: the size of the body. */
const NERVES = `
vec2 spot(vec2 p){return vec2(p.x-R.x*.5,p.y-H.y+H.z*1.02)/A;}
vec4 limbs(vec2 b){float arm=smoothstep(.08,.16,b.y)*(1.-smoothstep(.6,.62,b.y)),leg=smoothstep(.47,.56,b.y);
float l=-.115-.04*smoothstep(.3,.5,b.y),r=.1+.12*smoothstep(.26,.44,b.y);
return vec4(arm*smoothstep(l+.012,l-.012,b.x),arm*smoothstep(r-.012,r+.012,b.x),leg*step(b.x,.0)*step(-.2,b.x),leg*step(0.,b.x)*(1.-step(.215-.1*smoothstep(.55,.9,b.y),b.x)));}
float lost(float k){float at=mod(T+k*4.+2.6,16.);return smoothstep(4.,4.7,at)*(1.-smoothstep(13.4,14.6,at));}
vec2 nerve(vec2 p){vec4 m=texture2D(M,p/R);return m.rg;}
vec4 omen(vec2 p){
vec2 b=spot(p);vec4 who=limbs(b),off=vec4(lost(0.),lost(2.),lost(3.),lost(1.));
float gone=dot(who,off);
vec2 stray=vec2(0);
stray+=who.x*off.x*vec2(-5.+3.*sin(T*1.3),4.*sin(T*.9));stray+=who.y*off.y*vec2(5.+3.*sin(T*1.1+1.),4.*sin(T*1.2+2.));
stray+=who.z*off.z*vec2(-4.+2.5*sin(T*.8),3.);stray+=who.w*off.w*vec2(4.+2.5*sin(T+.7),3.);
float jerk=step(.93,noise(vec2(T*3.,who.x+who.y*3.+who.z*5.+7.)));stray+=gone*jerk*(h2(vec2(floor(T*18.),3.))-.5)*7.;
vec2 q=p-stray;vec2 m=nerve(q);
vec2 near=vec2(0);for(int i=0;i<12;i++){float a=float(i)*2.4,l=2.5+float(i)*.95;near+=nerve(q+l*vec2(cos(a),sin(a)))*(1.-float(i)*.055);}near/=8.4;
float way=length((b-vec2(.02,.06))*vec2(1.,.82));
float run=0.;for(int i=0;i<3;i++){float k=fract(T*.34+float(i)*.333);float d=(way-k*1.05)*A;run+=exp(-d*d/420.)*(1.-.5*k)+.35*exp(-max(-d,0.)/46.)*step(d,0.)*(1.-k);}
vec2 to=p-F.xy;float wave=F.z*exp(-dot(to,to)/3200.);
float spark=noise(vec2(way*30.,T*7.));
vec3 cold=mix(vec3(.44,.68,.63),cBone,.28),ash=mix(cBlood*1.1,cBone*.2,.35);
float alive=1.-gone;
float glow=(.34+.95*run+.8*wave)*alive;
vec3 c=cold*m.r*(.42+.12*sin(T*1.7-way*9.)+glow)*(.86+.28*spark);
c+=cold*near.r*(.16+.62*glow);
c+=mix(cold,vec3(1),.6)*m.r*pow(min(run,1.2),2.)*.3*alive;
float flick=dot(who,off*(1.-off))*4.*step(.45,noise(vec2(T*21.,way*3.)));
c=mix(c,ash*(m.r*.75+near.r*.16),gone);c+=cLamp*flick*(m.r+near.r*.7)*.8;
vec2 cut[4];cut[0]=vec2(-.125,.17);cut[1]=vec2(.105,.17);cut[2]=vec2(-.045,.5);cut[3]=vec2(.075,.5);
for(int i=0;i<4;i++){float o1=i==0?off.x:i==1?off.y:i==2?off.z:off.w;vec2 s=(b-cut[i])*A;float hit=pow(max(0.,sin(T*6.4+float(i)*2.)),12.);
float l=length(s),ray=noise(vec2(atan(s.y,s.x)*5.,floor(T*12.)));
c+=o1*(mix(cRose,cLamp,.4)*(.16+.9*hit)*exp(-l*l/(40.+90.*ray))+cBlood*.9*exp(-l/22.)*(.3+.5*hit));}
float skin=m.g,rim=clamp(near.g*1.25,0.,1.)*(1.-m.g)+m.g*(1.-clamp(near.g*1.18,0.,1.));
c+=mix(cold*.085,cBlood*.13,gone)*skin;c+=mix(cold*.55,cBlood*.8,gone)*rim*.42;
float mist=fbm(p/90.+vec2(0,-T*.03));vec3 back=cNight*(.55+.5*mist)+cold*.05*exp(-dot(p-H.xy,p-H.xy)/(R.x*R.x*.3));
vec2 e=min(p,R-p);back*=smoothstep(-.1,.4,min(e.x,e.y)/(R.x*.5));
float hush=(1.-.72*inBox(p,W,26.))*(1.-.66*smoothstep(.52,.2,length((p-H.xy-vec2(0,H.z*.04))*vec2(.8,1.))/H.z));
c=back+c*hush*smoothstep(.1,1.6,T-way*1.3);
c*=.97+.03*sin(p.y*1.6);
return vec4(c,1.)*smoothstep(0.,.5,T);}`

/** Somebody beats the page: a fist lands, what it hits cracks, and the blood of the knuckles runs. In M: red cracks, green blood. */
const BLOWS = `
vec4 glove(vec2 q){vec2 u=q*.5+.5;if(min(u.x,u.y)<0.||max(u.x,u.y)>1.)return vec4(0);return texture2D(I,u);}
vec4 omen(vec2 p){
vec2 shove=vec2(0);float hot=0.,dark=0.;vec4 hand=vec4(0);
for(int g=0;g<6;g++){vec4 s=P[g];if(s.w<=0.)continue;float age=T-s.z;if(age>1.2)continue;
vec2 far=p-s.xy;float l=length(far),side=s.w<.5?-1.:1.,seed=fract(s.w*2.);
if(age>0.){float ring=age*620.;shove+=far/max(l,1.)*exp(-pow((l-ring)/30.,2.))*13.*exp(-age*5.);hot=max(hot,exp(-age*4.)*exp(-l/110.));}
if(age>.5)continue;
vec4 sum=vec4(0);
for(int i=0;i<6;i++){float a=age-float(i)*(age<.02?.011:.004),k=clamp(1.+a/.26,0.,1.),back=smoothstep(.1,.5,a);k*=k*mix(1.,k,.5);
float size=R.x*.43*(mix(.1,1.,k)*(1.-.5*back)+(a>0.?.13*exp(-a*15.)*cos(a*44.):0.));
vec2 from=vec2(side*R.x*.42,R.y*.2),at=s.xy+from*((1.-k)+.4*back);
vec2 q=rot(side*(.62*(1.-k)+.3*back)+(seed-.5)*.5)*(p-at)/size;q.x*=side;
if(a>0.)q*=vec2(1.-.09*exp(-a*13.),1.+.07*exp(-a*13.));
sum+=glove(q)*smoothstep(0.,.35,k);}
sum/=6.;
dark=max(dark,smoothstep(-.26,0.,age)*(1.-smoothstep(.1,.5,age))*exp(-l*l/(R.x*R.x*.13)));
float up=dot(sum.rgb,vec3(.3,.6,.1))/max(sum.a,.01),skin=smoothstep(.12,.92,up);
vec2 q=rot(side*.3*smoothstep(.1,.5,age)+(seed-.5)*.5)*far/(R.x*.43);
float top=q.y+.62-.13*cos(q.x*9.),raw=smoothstep(.44,.62,fbm3(q*5.+seed*30.)+.34*exp(-top*top*9.)-.17),fleck=smoothstep(.66,.74,noise(q*17.+seed*50.));
vec3 c=mix(cNight*.1,mix(vec3(.16,.075,.06),vec3(.7,.52,.42),skin*skin),smoothstep(.02,.3,up));
c*=(.72+.5*fbm3(q*7.))*mix(1.,.42,smoothstep(-.35,.8,q.y))*mix(1.,.6,smoothstep(.2,1.,abs(q.x)));
float gore=max(raw,fleck*.8*smoothstep(.5,-.5,q.y)*step(.5,noise(q*4.+seed*9.)));c=mix(c,cBlood*(.18+1.05*skin*skin),gore*.88);c+=vec3(.5,.3,.26)*gore*smoothstep(.78,.95,skin)*smoothstep(.55,.75,noise(q*24.))*.45;
c*=mix(.5,1.,smoothstep(-.12,0.,age))*(1.-.55*smoothstep(.08,.45,age));
hand=lay(hand,vec4(c,1.)*sum.a*(1.-smoothstep(.24,.5,age)));}
p-=shove;vec2 e=min(p,R-p);
vec4 m=texture2D(M,p/R);
float lane=floor(p.x/5.),run=h1(vec2(lane,3.)),mid=1.-abs(fract(p.x/5.)*2.-1.),drip=0.;
if(run>.6)for(int i=1;i<6;i++)drip=max(drip,texture2D(M,(p-vec2(0,float(i)*21.*run))/R).g*(1.-float(i)*.13));
float wet=max(m.g,drip*smoothstep(.15,.6,mid));
float gx=texture2D(M,(p+vec2(1.5,0))/R).r-texture2D(M,(p-vec2(1.5,0))/R).r,gy=texture2D(M,(p+vec2(0,1.5))/R).r-texture2D(M,(p-vec2(0,1.5))/R).r;
vec2 out1=p-H.xy;float a=atan(out1.y,out1.x),far=length(out1/vec2(1.,1.35))/R.x;
float rage=noise(vec2(a*16.,floor(T*9.)*3.1))*noise(vec2(a*41.,floor(T*9.)*1.7+far*2.));
float lines=smoothstep(.3,.5,rage)*smoothstep(.42,.85,far);
float mist=fbm(p/105.+vec2(T*.05,-T*.09)),beat=.5+.5*sin(T*9.4);
float haze=clamp(smoothstep(R.x*.5,0.,min(e.x,e.y))*(.4+.8*mist)*(.72+.2*beat)+.2*mist,0.,.95);
vec4 o=vec4(cBlood*(.75+.4*mist+.1*beat),1.)*haze;
o=lay(o,vec4(cDeep*.6,1.)*lines*.62);
o=lay(o,vec4(cBlood*1.7,1.)*hot*.4);
o=lay(o,vec4(cNight*.1,1.)*dark*.7);
float gore=smoothstep(.34,.52,wet+(noise(p/4.)-.5)*.2);
o=lay(o,vec4(cBlood*(1.25-.5*wet)+cRose*.3*smoothstep(.12,0.,abs(wet-.5))*noise(p/9.),1.)*gore*.95);
float crack=smoothstep(.3,.62,m.r),lip=clamp((gx+gy)*-.9,0.,1.);
o=lay(o,vec4(mix(cBone*.72,cRose*.6,gore),1.)*lip*.8);
o=lay(o,vec4(mix(cNight*.2,cBlood*.35,.4),1.)*crack);
o*=1.-.5*words(p);
return lay(o,hand*(1.-.3*words(p)));}`

/** One eye takes the whole dial, and others look from the dark, two by two. They follow the finger; the ones under it shut. */
const EYES = `
vec3 ball(vec2 q,vec2 gaze,float seed,float pr,float ir){
vec2 g=q-gaze;g*=1.+.25*dot(gaze,gaze);float r=length(g),an=atan(g.y,g.x);
float net=abs(noise(vec2(an*4.+seed,r*3.2)+.9*noise(q*6.+seed))-.5),fine=abs(noise(vec2(an*9.,r*6.+seed)+.8*noise(q*13.))-.5);
float red=(smoothstep(.05,.0,net)+.6*smoothstep(.05,.0,fine))*smoothstep(ir*1.02,1.1,r);
vec3 w=mix(cBone*vec3(.98,.94,.88),cRose*.62,smoothstep(.4,1.05,length(q))*.75);
w=mix(w,cBlood*1.7,min(red,1.)*.72);
float k=clamp((r-pr)/(ir-pr),0.,1.),f=noise(vec2(an*14.+seed,r*3.))*.45+noise(vec2(an*31.,r*5.+seed))*.35+noise(vec2(an*63.,r*8.))*.2;
float ruff=.34+.1*noise(vec2(an*7.,seed))*2.-.1;
vec3 inner=cLamp*.86,outer=mix(vec3(.36,.39,.27),cBrass*.6,.35);
vec3 ic=mix(inner,outer,smoothstep(ruff-.12,ruff+.16,k+(f-.5)*.5));
ic*=.42+1.15*f;ic*=1.-.55*smoothstep(.1,.0,abs(k-ruff))*.5;
ic*=1.-.88*smoothstep(.76,1.,k);ic*=.66+.7*smoothstep(-ir,ir,g.y+g.x*.3);
w=mix(w,ic,smoothstep(.02,-.02,r-ir));w*=1.-.35*smoothstep(.12,0.,abs(r-ir-.02));
return mix(w,cNight*.16,smoothstep(.018,-.018,r-pr-.012*noise(vec2(an*6.,T*.6))));}
float lash(vec2 q,float top){float v=0.;
for(int i=-3;i<=3;i++){float id=floor(q.x*15.)+float(i),h=h1(vec2(id,4.)),x0=(id+.5+(h-.5)*.6)/15.;if(abs(x0)>.97)continue;
float y0=-.66*pow(max(0.,1.-x0*x0),.72)*top,l=.2+.13*h,k=(y0-q.y)/l;if(k<0.||k>1.)continue;
v=max(v,smoothstep(.02,.004,abs(q.x-x0-x0*.32*k*k-(h-.5)*.08*k)-.017*(1.-k)));}return v;}
vec4 eye(vec2 q,float lid,vec2 gaze,float seed,float big){
float ax=abs(q.x);if(ax>1.5||abs(q.y)>1.25)return vec4(0);
float bow=max(0.,1.-q.x*q.x),top=-.66*lid*pow(bow,.72)-.012,bot=.47*lid*pow(bow,.9)+.012;
float d=ax<1.?max(top-q.y,q.y-bot):length(vec2(ax-1.,q.y*.8))+.012;
float fold=exp(-abs(q.y-top*1.34+.1)*20.)*step(ax,1.)*bow,bag=exp(-abs(q.y-bot*1.5-.13)*14.)*bow;
float pores=noise(q*17.+seed)*.5+noise(q*5.+seed)*.5;
vec3 c=mix(cDeep*.8,cRose*.3+cBlood*.22,(.25+.6*pores)*smoothstep(.55,.0,d));
c*=1.-.7*fold;c*=1.-.45*bag;c+=cRose*.12*exp(-abs(q.y-top*1.34+.19)*16.)*bow;
c=mix(c,cBlood*.9,.5*exp(-max(d,0.)*9.));
vec4 o=vec4(c,1.)*smoothstep(.62,.05,d+.12*pores)*(big>.5?.95:.8);
float in1=smoothstep(.014,-.014,d);
if(in1>0.){float pr=big>.5?.3+.045*sin(T*1.1)+.03*F.z:.17+.05*sin(T*.8+seed);
vec3 w=ball(q,gaze,seed,pr,big>.5?.62:.47);
w*=mix(.16,1.,smoothstep(0.,.36,q.y-top));w*=mix(.55,1.,smoothstep(0.,.12,bot-q.y));w*=1.-.4*smoothstep(.55,1.,ax);
vec2 s=q-gaze*.5-vec2(-.17,-.2);w+=vec3(1.,.96,.88)*(big>.5?.42:.95)*smoothstep(.02,-.02,max(abs(s.x+s.y*.2)-.07,abs(s.y)-.1));
s=q-gaze*.5-vec2(.16,.17);w+=vec3(1)*.16*smoothstep(.09,.02,length(s));
w+=cRose*.55*exp(-abs(bot-.03-q.y)*55.)*(.5+.5*noise(vec2(q.x*20.,seed)));
w=mix(w,cRose*.55+cBlood*.3,smoothstep(.12,.05,length(q-vec2(-.93,.03))));
o=lay(o,vec4(w,1.)*in1);}
if(big>.5&&lid>.3)o=lay(o,vec4(cNight*.3,1.)*lash(q,lid)*.95);
return o;}
float blink(float s,float when){float len=3.2+4.*s,k=mod(T+s*20.,len);
return smoothstep(when,when+.5,T)*(1.-smoothstep(0.,.07,k)*(1.-smoothstep(.1,.26,k)));}
vec4 omen(vec2 p){
vec4 o=vec4(cNight*.6,1.)*(.35+.3*fbm3(p/60.));
vec2 C=vec2(R.x/2.15,R.x/3.7),g=p/C;float odd=mod(floor(g.y),2.);g.x+=.5*odd;vec2 id=floor(g),s=h2(id+3.);
vec2 c=(id+.5+(s-.5)*vec2(.2,.24))*C;c.x-=.5*odd*C.x;
float size=R.x*(.052+.03*s.x),tilt=(s.y-.5)*.7;vec2 q=rot(tilt)*(p-c);float side=q.x<0.?-1.:1.;
vec2 mine=c+vec2(side*size*1.42,0)*rot(tilt);
float reach=size*2.5,free=length((c-H.xy)*vec2(.9,1.))-H.z*1.2-size,talk=max(inBox(c,vec4(W.x-reach*.4,W.y-size,W.z+reach*.4,W.w+size),1.),inBox(c,vec4(N.x-reach*.4,N.y-size,N.z+reach*.4,N.w+size),1.));
vec2 to=F.xy-c;float near=F.z*smoothstep(size*3.4,size*1.8,length(to));
vec2 gaze=rot(tilt)*(normalize(to+.01)*vec2(.4,.17)*smoothstep(0.,90.,length(to)))+(h2(vec2(floor(T*5.),s.x*99.))-.5)*.025;
if(free>0.&&talk<.5&&s.x<.9){vec2 z=vec2((q.x-side*size*1.42)*-side,q.y)/size;gaze.x*=-side;
o=lay(o,eye(z,blink(s.y,.3+5.*s.x)*(1.-near)*(.7+.3*s.x),gaze,s.x*40.,0.)*vec4(vec3(.5+.45*s.y),1.));}
to=F.xy-H.xy;
vec4 big=eye((p-H.xy)/(H.z*1.4),blink(.31,0.),normalize(to+.01)*vec2(.12,.06)*smoothstep(0.,120.,length(to)),7.,1.);
o=lay(o,big*vec4(vec3(.8*(1.-.42*smoothstep(26.,6.,abs(abs(p.y-H.y)-H.z*.46))*smoothstep(H.z*.5,H.z*.2,abs(p.x-H.x)))),.98));
o.rgb*=1.-.4*words(p);
return o*smoothstep(0.,.8,T);}`


/** Somebody stands before the light. The lamp fails, and it is somebody else, and closer. In M: who it is. `A`: where the feet are. */
const SHADE = `
float who(vec2 p){return p.x<0.||p.y<0.||p.x>R.x||p.y>R.y?0.:texture2D(M,p/R).a;}
float soft(vec2 p,float r){float v=0.,all=0.;for(int i=0;i<22;i++){float k=float(i)+.5,a=k*2.4,l=sqrt(k/22.),w=1.2-l;v+=w*who(p+r*1.9*l*vec2(cos(a),sin(a)));all+=w;}return v/all;}
vec4 omen(vec2 p){
float LAP=6.5,at=mod(T,LAP),lamp=1.-.93*smoothstep(LAP-1.3,LAP-1.22,at)*step(.5,fract((at-LAP+1.3)*1.54));
lamp*=smoothstep(0.,.5,at);lamp*=.95+.05*sin(T*7.)*sin(T*4.3);
vec2 blow=p-F.xy;float gust=F.z*exp(-dot(blow,blow)/6000.);
vec2 q=p/150.;vec2 w=vec2(fbm3(q+vec2(T*.05,-T*.09)),fbm3(q+vec2(4.,-T*.07)));
float smoke=fbm(q*1.2+w*2.1+vec2(0,-T*.06));
vec2 b=p+(w-.5)*(5.+110.*gust)-normalize(blow+.01)*gust*30.;b.x+=sin(T*.5)*3.*clamp((A-p.y)/R.y,0.,1.);
float man=soft(b,1.8+gust*12.),near=soft(b,13.);
float door=length((p-vec2(R.x*.5,H.y+H.z*.35))/vec2(1.,1.7))/R.x;
float glow=exp(-door*door*5.2)*(.62+.62*smoothstep(.25,.75,smoke));
vec3 air=mix(cBrass*.34,mix(cLamp,cBone,.25)*1.08,clamp(glow*1.15,0.,1.))*(.06+glow)*lamp;
vec2 ray=p-vec2(R.x*.5,H.y-H.z*.3);air*=.78+.42*noise(vec2(atan(ray.x,ray.y)*8.,T*.12));
float ground=smoothstep(A-5.,A+22.,p.y),deep1=p.y-A;
vec3 floor1=cLamp*lamp*.34*exp(-pow((p.x-R.x*.5)/(R.x*.2+deep1*.5),2.))*exp(-deep1/(R.y*.24))*(.6+.6*noise(vec2(p.x/40.,p.y/3.)));
air=mix(air,floor1,ground);
vec2 fallen=vec2(R.x*.5+(b.x-R.x*.5)/(1.+max(deep1,0.)*.0035),A-deep1*1.15);
air*=1.-.92*ground*soft(fallen,3.+max(deep1,0.)*.03);
vec3 dark=cNight*.3+cBrass*.05*smoke*lamp;
dark+=mix(cLamp,cBone,.3)*lamp*.2*glow*smoothstep(.8,.45,near)*smoothstep(.4,.9,man);
vec3 c=mix(air,dark,smoothstep(.3,.7,man));
c+=cLamp*lamp*glow*.16*near*(1.-man);
for(int i=0;i<2;i++){float L=float(i),G=30.+17.*L;vec2 m=p+vec2(sin(T*.3+L)*16.,-T*(5.+4.*L))+gust*60.;vec2 id=floor(m/G),h=h2(id+L*50.);
c+=cLamp*lamp*glow*.6*smoothstep(1.4+L*.5,.2,length(m-(id+.15+.7*h)*G))*(.5+.5*sin(T*2.+h.x*30.));}
c*=1.-.62*words(p)*(1.-.6*man);
return vec4(c,1.)*smoothstep(0.,1.2,T);}`

/** The eyes give up: all is dark but a slit, where the words still are. A touch opens it for a moment. `A` is how open they are. */
const LIDS = `
float hairs(float x,float y,float way,float tall){float v=0.;
for(int i=-4;i<=4;i++){float id=floor(x/9.)+float(i),h=h1(vec2(id,way+5.)),l=tall*(.5+.6*h);
if(y<0.||y>l)continue;float k=y/l,cx=(id+.5+(h-.5)*.7)*9.+((id*9.-R.x*.5)/(R.x*.5)*.62+(h-.5)*.35)*y*(.35+.65*k);
v=max(v,smoothstep(1.4,-.8,abs(x-cx)-1.7*(1.-k)));}return v;}
vec4 omen(vec2 p){
float x=(p.x-R.x*.5)/(R.x*.5),mid=W.y+22.,bow=max(0.,1.-x*x*(1.32-.9*A)),reach=A*A*R.y*.75+A*46.;
float up=p.y-(mid-reach*bow),low=(mid+reach*.94*bow)-p.y,d=min(up,low);
float tall=min(30.,8.+reach*.3);
float dark=1.-smoothstep(-2.,12.+46.*A,d);
dark=max(dark,.9*max(hairs(p.x,up,1.,tall),hairs(p.x,low,2.,tall*.6))*smoothstep(0.,.2,bow));
dark=max(dark,(1.-A)*.3);
vec2 z=p/R.x;float swim=fbm3(z*3.4+vec2(T*.07,-T*.05)+.8*fbm3(z*2.+T*.06));
vec3 c=cNight*.34+cBlood*.16*smoothstep(.5,.8,swim);
c+=cBlood*.42*exp(-abs(d+3.)/5.)*bow*(.4+.6*A);
float in1=smoothstep(4.,-4.,d);c+=cLamp*.05*exp(d/70.)*in1*A;
return vec4(c,1.)*dark;}`

/** A hotel corridor with no end. The lamps fail one by one, some doors are open, and the finger only turns the head. */
const HALL = `
vec4 omen(vec2 p){
float gone=5.5*T-6.*(1.-exp(-T/1.6)),pace=T*20.,step1=pace-6.*(1.-exp(-T/1.6));gone+=.07*sin(step1);
vec2 v=F.xy+vec2(sin(step1*.5)*13.,abs(sin(step1*.5))*-19.+6.);
vec2 r=rot(sin(step1*.5)*.04+sin(T*.9)*.05)*(p-v)/(R.x*(.5+.018*abs(sin(step1*.5))));
r*=1.+.05*sin(T*.8+length(r)*2.);
vec2 raw=r;float zw=1./max(abs(r.x),.0001),zf=(r.y<0.?1.32:1.)/max(abs(r.y),.0001),z=min(zw,zf);
float Z=z+gone,LAP=2.3,k=floor(Z/LAP),u=Z-k*LAP-LAP*.5;
vec2 h=h2(vec2(mod(k,97.),r.x>0.?4.:9.));vec3 c;float shine=0.;
if(zw<zf){float Y=r.y*z;
float near=smoothstep(5.,1.6,z),stripe=mix(smoothstep(.35,.5,abs(fract(Z*4.)-.5)),.35,near);
vec2 m=vec2(fract(Z*4.)-.5,fract(Y*4.+.5*floor(Z*4.))-.5);
float motif=smoothstep(.05,.0,abs(length(m*vec2(1.,.8))-.2-.07*cos(atan(m.y,m.x)*4.)));
c=mix(cBrass*.34,cBlood*.6,.55)*(.7+.4*stripe)+cBrass*.3*motif*(1.-.75*near);
c*=1.+near*1.5*(noise(vec2(Z*.55,Y*34.))-.5);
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
float near=smoothstep(4.,1.4,z);c*=1.+near*1.5*(noise(vec2(X*40.,Z*.5))-.5);
float rug=smoothstep(.56,.53,abs(X));vec2 m=abs(fract(vec2(X*2.7+.5,Z*1.6))-.5);
vec3 rc=mix(cBlood*1.05,cBrass*.5,clamp(smoothstep(.05,.02,abs(m.x+m.y-.34))+smoothstep(.03,.015,abs(abs(X)-.48)),0.,1.));
rc=mix(rc,cBlood*.95,near*.6*step(abs(X),.44));c=mix(c,rc*(.7+.45*noise(vec2(X*30.,Z*mix(30.,.9,near)))),rug);
}else{float X=r.x*z;c=mix(cBrass*.3,cDeep,.35)*(.6+.5*fbm3(vec2(X*3.,Z*2.)));
shine=smoothstep(.25,.12,length(vec2(X,u)))*1.7;c*=1.-.5*smoothstep(.02,.0,abs(abs(X)-.7));}
float dies=h1(vec2(mod(k,89.),2.)),ahead=k*LAP+LAP*.5-gone;
float on=step(.24,dies)*(dies>.68?step(.35,fract(sin(floor(T*5.)+k)*43.7)):1.)*smoothstep(-.2,1.1,ahead);
float pool=on*exp(-u*u*2.2)*2.5+.36;
if(r.y>0.)pool=mix(pool,.95,.8*smoothstep(4.5,1.6,z));
c=c*pool*(cLamp*1.5+.15)+shine*cLamp*(on*step(r.y,0.)+step(0.,r.y));
c*=exp(-z*.2)*1.5;c=mix(c,cNight*.4,smoothstep(4.5,13.,z));
vec2 e=(p-v-vec2(0,6.))/vec2(40.,54.);float end=max(abs(e.x),abs(e.y));
c+=cLamp*(.8*smoothstep(.05,.0,abs(end-1.))+.34*exp(-max(end-1.,0.)*4.)*step(1.,end)*(.8+.2*sin(T*13.)*sin(T*5.)));
float out1=length(raw),turn=atan(raw.y,raw.x)*17.,lane=floor(turn),luck=h1(vec2(mod(lane,107.),6.));
float run=fract(.16/max(out1,.05)*1.6+T*(2.1+luck)+luck*7.),dash=step(.45,luck)*smoothstep(.5,.0,abs(fract(turn)-.5))*smoothstep(.55,.95,run)*smoothstep(1.,.97,run);
c+=mix(cLamp,cBone,.4)*dash*.34*smoothstep(.45,1.3,out1);
c*=1.-(.42+.2*sin(T*7.))*smoothstep(.75,2.1,out1);
c*=mix(1.,.42,words(p));
return vec4(c,1.)*smoothstep(0.,.7,T);}`

/** Somebody laughed all over the page, and drew it: a grin in lipstick and chalk that says the same again and again. In M: the red and the chalk. */
const GRIN = `
vec4 omen(vec2 p){
float fit=smoothstep(-.25,.6,sin(T*1.15)),ha=abs(sin(T*9.2))*fit;
vec2 w=p+(vec2(noise(p/9.),noise(p/9.+30.))-.5)*1.6;
vec2 m=texture2D(M,w/R).rg;
float lane=floor(p.x/6.),run=h1(vec2(lane,8.)),mid=1.-abs(fract(p.x/6.)*2.-1.),drip=0.;
if(run>.66)for(int i=1;i<12;i++)drip=max(drip,texture2D(M,(p-vec2(0,float(i)*6.*run))/R).r*(1.-float(i)*.06));
drip*=smoothstep(.2,.7,mid)*smoothstep(1.,5.,T);
float grain=noise(p/1.7),dry=noise(p/4.3);
vec2 e=min(p,R-p);float edge=min(e.x,e.y)/(R.x*.5),wall=fbm(p/62.);
vec4 o=vec4(mix(cNight*.5,cDeep*1.5,wall),1.)*.86;
o.rgb+=cBlood*(.34+.3*ha)*smoothstep(.62,0.,edge)*(.4+wall);
float smear=0.;for(int i=1;i<5;i++)smear+=texture2D(M,(p-vec2(float(i)*7.,float(i)*-2.5))/R).r;
o=lay(o,vec4(cBlood*1.2,1.)*smear*.11*(.4+dry));
float chalk=m.g*smoothstep(.22,.62,grain+.42*m.g+.18*dry);
o=lay(o,vec4(cBone*(.7+.25*wall),1.)*chalk*(.5+.3*wall)*(1.-.75*words(p)));
float red=smoothstep(.3,.62,max(m.r*(.72+.5*dry+.25*grain),drip*.9));
vec3 rc=mix(cBlood*1.35,cBlood*2.1+cRose*.1,dry);rc=mix(rc,cBlood*.8,drip*.5*(1.-m.r));
rc+=cRose*.35*smoothstep(.62,.8,grain)*m.r*dry;
o=lay(o,vec4(rc,1.)*red*.97*(1.-.6*words(p)));
return o*smoothstep(0.,.5,T);}`


/** One lamp, and hands of shadow around its light. They come closer while it dies, and nobody can carry it away. */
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

/** A blackboard. The same figure in chalk, again and again around the dial, and the count of the times. In M: the figure, and the count. `P[0]`: the chalk. */
const BOARD = `
vec4 omen(vec2 p){
vec2 q=p-H.xy;float far=length(q)/H.z;
vec2 at=p+(vec2(noise(p/5.),noise(p/5.+40.))-.5)*1.5;
vec4 m=texture2D(M,at/R);
float dust=0.,rub=0.;for(int i=0;i<8;i++){float a=float(i)*.785;dust+=texture2D(M,(p+5.*vec2(cos(a),sin(a)))/R).r;rub+=texture2D(M,(p+vec2(float(i)*7.-24.,float(i)*3.-10.))/R).r;}dust/=8.;rub/=8.;
float cloud=fbm(p/vec2(120.,70.)),swipe=noise(vec2(dot(p,vec2(.42,.9))/7.,dot(p,vec2(.9,-.42))/190.)),grit=noise(p/1.25),tooth=noise(p/2.3+9.);
vec3 slate=mix(vec3(.045,.062,.056),vec3(.115,.14,.128),cloud*.75+.25*swipe);
slate+=vec3(.05)*smoothstep(.48,.78,swipe)*smoothstep(.35,.7,cloud);slate+=.016*(grit-.5);
vec3 chalk=vec3(.93,.92,.86);
float quiet=1.-.72*smoothstep(.46,.22,length(q*vec2(.8,1.)/H.z));
float line=smoothstep(.16,.62,m.r*(.62+.75*tooth))*(.5+.75*grit);
float marks=smoothstep(.14,.55,m.b*(.55+.85*tooth))*(.55+.7*grit);
vec3 c=slate+chalk*(dust*.12+rub*.07*swipe)*quiet;
c=mix(c,chalk,clamp(line*.8,0.,.92)*quiet*(1.-.86*words(p)));
c=mix(c,chalk,clamp(marks*.72,0.,.85)*(1.-.92*words(p)));
vec2 tip=p-P[0].xy;float l=length(tip);
if(P[0].w>0.){c=mix(c,chalk,smoothstep(3.6,2.,l));c+=chalk*.2*exp(-l/7.)*(.5+grit);
vec2 bit=tip-vec2(0,6.+mod(T*46.,46.));c+=chalk*.5*smoothstep(1.6,.4,length(bit-vec2(5.*sin(floor(T)*7.),0)))*step(.3,fract(T*3.1));}
vec2 e=min(p,R-p);float edge=min(e.x,e.y);
c*=.55+.45*smoothstep(8.,70.,edge);
float along=e.x<e.y?p.y:p.x,wood=noise(vec2(edge/1.7,along/46.))*.6+.4*noise(vec2(edge/3.,along/9.));
vec3 plank=mix(cDeep*1.6,cBrass*.5,wood)*(.55+.6*smoothstep(0.,4.,edge)*smoothstep(11.,7.,edge));
c=mix(c,plank,smoothstep(10.6,9.6,edge));c*=1.-.6*smoothstep(3.5,0.,abs(edge-11.5));
return vec4(c,1.)*smoothstep(0.,.5,T);}`

export const OMEN_SHADERS: readonly string[] = [FOG, NERVES, BLOWS, EYES, SHADE, LIDS, HALL, GRIN, HANDS, BOARD].map((source) => COMMON + source)
