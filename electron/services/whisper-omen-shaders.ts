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
float words(vec2 p){return max(inBox(p,N+vec4(0,0,0,24),26.),inBox(p,W,30.));}
vec4 lay(vec4 low,vec4 top){return top+low*(1.-top.a);}
vec4 omen(vec2 p);
void main(){gl_FragColor=clamp(omen(vec2(gl_FragCoord.x/S,R.y-gl_FragCoord.y/S)),0.,1.);}
`

/** Fog on cold glass. The finger wipes it and the water runs. */
const FOG = `
float wet(vec2 p){return 1.-texture2D(M,p/R).r;}
vec4 omen(vec2 p){
vec2 q=p/170.;float t=T*.045;
vec2 w=vec2(fbm3(q+t),fbm3(q*1.1+vec2(5.2,-t*1.4)));
float f=fbm(q*1.25+w*2.4+vec2(t*.8,-t));
float lane=floor(p.x/7.),run=h1(vec2(lane,3.)),mid=1.-abs(fract(p.x/7.)*2.-1.);
float drops=0.;if(run>.62){for(int i=1;i<5;i++)drops=max(drops,wet(p-vec2(0,float(i)*24.*run))*(1.-float(i)*.17));drops*=smoothstep(.25,.7,mid);}
float open=max(smoothstep(.2,.8,wet(p)+(f-.5)*.9),smoothstep(.4,.9,drops)*.85);
float low=mix(1.,.34,smoothstep(H.y+H.z*.92,H.y+H.z*1.3,p.y+(f-.5)*60.));
float thick=clamp(.74+.85*(f-.36),0.,1.)*smoothstep(0.,1.,T/3.2-1.1*f+.35);
float a=thick*low*(1.-open)*(1.-.8*inBox(p,W,34.))*(1.-.6*inBox(p,N,26.))*(1.-.7*smoothstep(H.z*.62,H.z*.3,length(p-H.xy)));
vec3 lit=mix(cPage*.74,mix(cPage,vec3(1),.5),smoothstep(.28,.74,f+w.x*.18-.06));
float rim=open*(1.-open)*4.*low;
lit=mix(lit,cPage*.5,rim*.45);a=max(a,rim*.3);
return vec4(lit*a,a);}`

/** All the nerves of a body, lit from the brain. The orders run along them, but one limb and then another goes dark, and moves by itself. In M: the nerves, and the body. `A`: the size of the body. */
const NERVES = `
vec2 spot(vec2 p){return vec2(p.x-R.x*.5,p.y-H.y+H.z*1.02)/A;}
vec4 limbs(vec2 b){float arm=smoothstep(.08,.16,b.y)*(1.-smoothstep(.6,.62,b.y)),leg=smoothstep(.47,.56,b.y);
float l=-.115-.04*smoothstep(.3,.5,b.y),r=.1+.12*smoothstep(.26,.44,b.y);
return vec4(arm*smoothstep(l+.012,l-.012,b.x),arm*smoothstep(r-.012,r+.012,b.x),leg*step(b.x,.0)*step(-.2,b.x),leg*step(0.,b.x)*(1.-step(.215-.1*smoothstep(.55,.9,b.y),b.x)));}
float lost(float k,float along){float at=mod(T+k*4.+2.6,16.);return clamp((at-4.)/2.6,0.,1.3)*(1.-smoothstep(13.4,14.8,at)*1.)*1.3-along;}
vec2 nerve(vec2 p){vec4 m=texture2D(M,p/R);return m.rg;}
vec4 omen(vec2 p){
vec2 b=spot(p);vec4 who=limbs(b),fuse=vec4(lost(0.,(b.y-.17)/.45),lost(2.,(b.y-.17)/.45),lost(3.,(b.y-.5)/.48),lost(1.,(b.y-.5)/.48)),off=smoothstep(vec4(0),vec4(.07),fuse);
float ember=dot(who,exp(-abs(fuse-.03)*26.))*step(.001,dot(who,off)+dot(who,step(vec4(-.12),fuse)));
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
float flick=dot(who,off*(1.-off))*4.*step(.45,noise(vec2(T*5.,way*3.)));
c=mix(c,ash*(m.r*.75+near.r*.16),gone);c+=cLamp*flick*(m.r+near.r*.7)*.5;
float crackle=.55+.45*noise(vec2(T*17.,way*40.));c+=ember*crackle*(vec3(1.,.62,.36)*m.r*1.5+cRose*near.r*.95+cBlood*.35*m.g);
vec2 heart=(b-vec2(-.012,.19))*A;float thump=mod(T*1.2,1.),pump=exp(-thump*8.)+.6*exp(-abs(thump-.26)*15.);
c+=mix(cRose,cBlood,.4)*(.1+.42*pump)*exp(-dot(heart,heart)/(170.+130.*pump))*m.g;
c+=vec3(.75,1.,.95)*near.r*exp(-dot(b*vec2(1.,1.1),b*vec2(1.,1.1))*420.)*(.12+.12*spark);
vec2 cut[4];cut[0]=vec2(-.125,.17);cut[1]=vec2(.105,.17);cut[2]=vec2(-.045,.5);cut[3]=vec2(.075,.5);
for(int i=0;i<4;i++){float o1=i==0?off.x:i==1?off.y:i==2?off.z:off.w;vec2 s=(b-cut[i])*A;float hit=pow(max(0.,sin(T*6.4+float(i)*2.)),12.);
float l=length(s),ray=noise(vec2(atan(s.y,s.x)*5.,floor(T*12.)));
c+=o1*(mix(cRose,cLamp,.4)*(.16+.9*hit)*exp(-l*l/(40.+90.*ray))+cBlood*.9*exp(-l/22.)*(.3+.5*hit));}
float skin=m.g,rim=clamp(near.g*1.25,0.,1.)*(1.-m.g)+m.g*(1.-clamp(near.g*1.18,0.,1.));
float flesh=fbm(vec2(b.x*34.,b.y*15.)+3.);c+=mix(cold*.17,cBlood*.2,gone)*skin*(.25+1.1*flesh*flesh)*(.75+.5*run*alive);c+=mix(cold*.55,cBlood*.8,gone)*rim*.42;
float mist=fbm(p/90.+vec2(0,-T*.03));vec3 back=cNight*(.55+.5*mist)+cold*.05*exp(-dot(p-H.xy,p-H.xy)/(R.x*R.x*.3));
vec2 e=min(p,R-p);back*=smoothstep(-.1,.4,min(e.x,e.y)/(R.x*.5));
float hush=(1.-.72*inBox(p,W,26.))*(1.-.8*smoothstep(.52,.2,length((p-H.xy-vec2(0,H.z*.04))*vec2(.8,1.))/H.z));
c=back+c*hush*smoothstep(.1,1.6,T-way*1.3);
c*=.97+.03*sin(p.y*1.6);
return vec4(c,1.)*smoothstep(0.,.5,T);}`

/** Clean paper, and what splashes on it: it shines while it is wet, runs down and dries. In M: red for how much of it there is. `A`: how much of it the paper still keeps. P: drops in the air (x, y, size, where they go). */
const SPLASH = `
float wet(vec2 p){return texture2D(M,p/R).r;}
vec4 omen(vec2 p){
float grain=fbm(p/2.6),old=fbm(p/120.+3.),fibre=noise(p*vec2(.22,1.1)+old*4.);
vec3 paper=cPage*(.93+.1*old+.05*(grain-.5)+.03*(fibre-.5));
vec2 v=(p-R*.5)/R;paper*=1.-.5*pow(clamp(dot(v,v)*2.,0.,1.),1.6);paper=mix(paper,paper*vec3(1.,.93,.8),smoothstep(.45,.75,old)*.5);
float quiet=max(max(inBox(p,N+vec4(1,0,-1,0)*R.x*.14,40.),inBox(p,W+vec4(1,0,-1,0)*R.x*.05,38.)),smoothstep(H.z*1.02,H.z*.6,length((p-H.xy)*vec2(1.,.9))));
float ragged=.6*noise(p/5.)+.4*noise(p/17.),keep=smoothstep(.0,.16,quiet-ragged*.85);
float mid=wet(p),near=0.,wide=0.;vec2 lean=vec2(0);
for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 d=vec2(cos(a),sin(a));float l=wet(p+d*6.5);near+=wet(p+d*1.8);wide+=l;lean+=d*l;}
near=(near+mid)/9.;wide/=8.;
float in1=smoothstep(.26,.44,mid),deep=clamp(.2*near+.8*wide,0.,1.),run=texture2D(M,p/R).g;
keep*=1.-.6*smoothstep(.15,.4,run);
float pool=fbm(p/38.+7.),fresh=A*A;
vec3 red=mix(vec3(.5,.02,.018),vec3(.3,.004,.012),smoothstep(.25,1.,deep+.35*(pool-.5)));
red*=.62+.42*fbm(p/9.)+.4*pool;
float rim=smoothstep(.98,.5,near);red=mix(red,vec3(.24,.004,.008),rim*.55*smoothstep(.1,.5,wide));
vec2 q=p/27.+vec2(0,-T*.05);vec3 n=normalize(vec3(-lean*.09+(vec2(fbm3(q),fbm3(q+9.))-.5)*.5*smoothstep(.55,1.,wide),1.));
float shine=pow(max(dot(n,normalize(vec3(-.2,-.34,.9))),0.),46.);
red+=vec3(.95,.72,.66)*shine*.34*fresh*smoothstep(.62,.95,wide)*(.4+.9*pool);
red+=vec3(.3,.02,.015)*(.5-n.y)*.22*fresh*smoothstep(.5,.9,wide);
vec3 brown=mix(paper*vec3(.72,.5,.38),vec3(.36,.17,.1),deep*.8);red=mix(brown,red,smoothstep(.35,.95,A));
vec3 c=paper;
float seep=smoothstep(.02,.5,wide)*(1.-in1)*(1.-keep);c*=mix(vec3(1),vec3(.9,.62,.56),seep*.4*smoothstep(0.,.7,A));
float held=smoothstep(0.,.5,A);
c=mix(c,mix(c*red*1.9,red,smoothstep(.1,.6,wide)*.8+.2),in1*held*(1.-keep));c=mix(c,c*vec3(.95,.76,.7),smoothstep(.1,.8,wide)*keep*.3*held);
for(int i=0;i<6;i++){vec4 d=P[i];if(d.z<.5)continue;
vec2 way=vec2(cos(d.w),sin(d.w)),tail=d.xy-way*d.z*3.4;
c*=1.-.3*smoothstep(d.z*.9,-d.z*.6,limb(p-vec2(d.z*.9,d.z*1.6),tail,d.xy,.4,d.z));
float body=limb(p+(noise(p/6.+T*3.)-.5)*d.z*.5,tail,d.xy,.3,d.z),there=smoothstep(.8,-.6,body);
vec3 b=mix(vec3(.6,.03,.03),vec3(.3,.004,.01),smoothstep(0.,-d.z,body));
b+=vec3(1.,.88,.82)*smoothstep(d.z*.34,0.,length(p-d.xy+d.z*vec2(.3,.38)))*.9;
c=mix(c,b,there*(1.-.7*words(p)));}
return vec4(c,1.)*smoothstep(0.,.25,T);}`

/** One eye takes the whole dial, and others look from the dark, two by two. They follow the finger; the ones under it shut. */
const EYES = `
vec3 look(vec2 q,vec2 gaze,float lid,float wide){
float lx=clamp((q.x+.045)/.8,-1.,1.),mid=.11-.096*q.x,bow=sqrt(1.-lx*lx),top=mid-.565*bow,bot=mid+.335*bow;
float edge=mix(bot-.015,top,lid),low=top-.55;
if(q.y<edge)q.y=q.y>low?low+(q.y-low)*(top-low)/(edge-low):q.y;
else{vec2 g=q-gaze;float r=length(g),ring=length((q-vec2(-.04,mid-.11))/vec2(.8,.46));
q-=gaze*(1.-smoothstep(.34,.72,r))*(1.-smoothstep(.86,1.04,ring));r=length(q);
if(r<.365)q*=(r<wide?r*.108/wide:mix(.108,.365,(r-wide)/(.365-wide)))/max(r,.001);}
vec3 c=texture2D(I,clamp(q*.5+.5,.002,.998)).rgb;
float under=smoothstep(.0,.2,q.y-top);
return c*mix(1.,.5+.5*under,smoothstep(edge-.012,edge+.012,q.y));}
float blink(float s,float when){float len=3.2+4.*s,k=mod(T+s*20.,len);
return smoothstep(when,when+.5,T)*(1.-smoothstep(0.,.07,k)*(1.-smoothstep(.1,.26,k)));}
vec3 grade(vec3 c){float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,1.12);c=c*c*(1.7-.7*c);c/=1.+.45*max(max(c.r,c.g),c.b);return c*vec3(1.02,.93,.82);}
/* The small ones, two by two, that open around the letter while somebody writes */
vec4 crowd(vec2 p,vec4 o){if(A<.02)return o;
vec4 box=P[0];
for(int k=0;k<2;k++){float n=float(k);vec2 C=vec2(R.x/(3.1+n*.9),R.x/(6.2+n*1.7)),g=(p+n*vec2(23.,17.))/C;float odd=mod(floor(g.y),2.);g.x+=.5*odd;vec2 id=floor(g),s=h2(id+31.+n*9.);
vec2 c=(id+.5+(s-.5)*.3)*C-n*vec2(23.,17.);c.x-=.5*odd*C.x;
float size=R.x*(.041-.011*n+.016*s.x),tilt=(s.y-.5)*.8;vec2 q=rot(tilt)*(p-c);float side=q.x<0.?-1.:1.;
vec2 gap=max(max(box.xy-c,c-box.zw),0.);float far=length(gap),reach=size*2.4;
float wish=smoothstep(R.y*.5,0.,far),come=smoothstep(0.,.3,A*1.3-.75*fract(s.x*7.3+s.y)*(1.1-.6*wish));
float over=max(inBox(c,box+vec4(-reach*.55,-40.-size*1.6,reach*.55,24.+size),1.),max(inBox(c,W+vec4(-reach*.3,-size,reach*.3,size),1.),inBox(c,N+vec4(-reach*.3,-size,reach*.3,size),1.)));
if(over>.5||s.y>.45+.6*wish||length(c-H.xy)<H.z*1.5+size)continue;
vec2 z=vec2((q.x-side*size*1.4)*side,q.y)/size*.92,to=F.xy-c,gaze=rot(tilt)*(normalize(to+.01)*vec2(.3,.1))+(h2(vec2(floor(T*6.),s.x*99.))-.5)*.02;gaze.x*=side;
float d=length(z*vec2(.95,1.25));if(d>1.02)continue;
o=lay(o,vec4(grade(look(z,gaze,come*(.9+.1*blink(s.y,.0)),.1))*(.75+.5*s.y)*smoothstep(1.02,.55,d),smoothstep(1.02,.62,d))*smoothstep(0.,.35,come));}
return o;}
vec4 omen(vec2 p){
vec4 o=vec4(cNight*.6,1.)*(.35+.3*fbm3(p/60.));
o=crowd(p,o);
vec2 to,gaze;
vec2 C=vec2(R.x/2.15,R.x/3.7),g=p/C;float odd=mod(floor(g.y),2.);g.x+=.5*odd;vec2 id=floor(g),s=h2(id+3.);
vec2 c=(id+.5+(s-.5)*vec2(.2,.24))*C;c.x-=.5*odd*C.x;
float size=R.x*(.056+.03*s.x),tilt=(s.y-.5)*.7;vec2 q=rot(tilt)*(p-c);float side=q.x<0.?-1.:1.;
vec2 mine=c+vec2(side*size*1.42,0)*rot(tilt);
float reach=size*2.5,free=length((c-H.xy)*vec2(.9,1.))-H.z*1.45-size,talk=max(inBox(c,vec4(W.x-reach*.4,W.y-size,W.z+reach*.4,W.w+size),1.),inBox(c,vec4(N.x-reach*.4,N.y-size,N.z+reach*.4,N.w+size),1.));
to=F.xy-c;float near=F.z*smoothstep(size*3.4,size*1.8,length(to));
vec2 jit=(h2(vec2(floor(T*5.),s.x*99.))-.5)*.025;gaze=rot(tilt)*(normalize(to+.01)*vec2(.27,.07)*smoothstep(0.,90.,length(to)))+jit;
if(free>0.&&talk<.5&&s.x<.9){vec2 z=vec2((q.x-side*size*1.42)*side,q.y)/size*.92;gaze.x*=side;
float d=length(z*vec2(.95,1.25)),lid=blink(s.y,.3+2.4*s.x)*(1.-near)*(.86+.14*s.x);
if(d<1.02)o=lay(o,vec4(grade(look(z,gaze,lid,.13+.03*sin(T*.8+s.x*9.)))*(.62+.5*s.y)*smoothstep(1.02,.55,d),smoothstep(1.02,.62,d)));}
to=F.xy-H.xy;vec2 z=(p-H.xy)/(H.z*2.08);
gaze=normalize(to+.01)*vec2(.13,.05)*smoothstep(0.,120.,length(to))+(h2(vec2(floor(T*3.7),2.))-.5)*.014;
float d=length(z*vec2(.86,1.08)-vec2(0,.03)),fear=.165+.035*sin(T*1.1)+.012*sin(T*6.6)+.035*F.z;
vec3 e=grade(look(z,gaze,blink(.31,0.),fear));
float ring=length((z-vec2(-.04,.0))/vec2(.82,.5)),in1=smoothstep(1.06,.95,ring);
e*=mix(.42,1.12,in1);e=mix(e,e*vec3(1.1,.74,.68),in1*smoothstep(.45,1.,ring));
float hush=smoothstep(24.,5.,abs(abs(p.y-H.y)-H.z*.46))*smoothstep(H.z*.5,H.z*.2,abs(p.x-H.x));
e*=1.-.5*hush;
o=lay(o,vec4(e*smoothstep(1.,.5,d),smoothstep(1.,.66,d)));
o.rgb*=1.-.45*words(p);
return o*smoothstep(0.,.8,T);}`

/**
 * A door is open, and somebody stands in it, against the light. The lamp fails, and it is somebody else, and closer. In M: who it is.
 * `A`: where the feet are. The heads are always at the height of the eyes, so whoever comes closer only grows down. P: the head (x, y).
 */
const SHADE = `
float who(vec2 p){return p.x<0.||p.y<0.||p.x>R.x||p.y>R.y?0.:texture2D(M,p/R).a;}
float soft(vec2 p,float r){float v=0.,all=0.;for(int i=0;i<16;i++){float k=float(i)+.5,a=k*2.4,l=sqrt(k/16.),w=1.2-l;v+=w*who(p+r*1.9*l*vec2(cos(a),sin(a)));all+=w;}return v/all;}
vec4 omen(vec2 p){
float LAP=6.5,at=mod(T,LAP),dim=max(at-LAP+1.3,0.)*1.54,lamp=1.-.96*smoothstep(.22,.5,fract(dim))*(1.-smoothstep(.86,1.,fract(dim))*step(dim,1.));
lamp*=smoothstep(0.,1.3,at);lamp*=.95+.05*sin(T*7.)*sin(T*4.3);
float half1=R.x*.335,top=N.w+4.,foot=H.y+H.z*1.2,eyes=P[0].y;
vec2 q=p-vec2(H.x,0);float deep1=(p.y-eyes)/(foot-eyes);
vec2 w=vec2(fbm3(p/130.+vec2(T*.05,-T*.07)),fbm3(p/130.+vec2(4.,-T*.05)));float smoke=fbm(p/110.+w*1.6+vec2(0,-T*.05));
float in1=smoothstep(1.6,-1.6,max(abs(q.x)-half1,max(top-p.y,p.y-foot)));
vec2 g=vec2(q.x/half1,(p.y-mix(top,foot,.42))/(foot-top)*1.7);float glow=exp(-dot(g,g)*.75);
vec3 warm=mix(cLamp,cBone,.35);
vec3 back=mix(cBrass*.3,warm*1.25,clamp(glow*1.15,0.,1.))*(.35+.75*glow)*(.62+.6*smoke);
back*=.8+.2*smoothstep(-3.,3.,p.y-foot+ (foot-top)*.17);
float man=soft(p,1.3),halo=soft(p,4.);
float wall=fbm(vec2(p.x/9.,p.y/90.)),paper=.5+.5*sin(q.x*.42)*sin(p.y*.11);
vec3 c=cNight*.42+cBrass*.028*(wall+.4*paper);
float away=length(max(vec2(abs(q.x)-half1,max(top-p.y,p.y-foot)),0.));
c+=warm*lamp*(.2*exp(-away/26.)+.07*exp(-away/110.))*(.5+.6*smoke);
float side=abs(q.x)-half1,frame=step(0.,side)*smoothstep(13.,11.,side)*step(top-13.,p.y)*step(p.y,foot)+step(0.,top-p.y)*step(top-p.y,12.)*step(side,12.);
c=mix(c,mix(cDeep*1.3,cBrass*.42,lamp*smoothstep(12.,0.,max(side,top-p.y)))*(.6+.6*wall),clamp(frame,0.,1.));
if(p.y>foot){float k=deep1,run=q.x/(half1*k),far=(k-1.);
float beam=smoothstep(1.12+.1*far,.82-.12*far,abs(run))*exp(-far*.62);
float board=fract(run*3.2),seam=smoothstep(.0,.05,board)*smoothstep(1.,.95,board),wood=.55+.7*noise(vec2(run*42.,p.y/36.));
float fy=A-(p.y-A)*.55;vec2 cast1=vec2(P[0].x+(p.x-P[0].x)/(1.+max(p.y-A,0.)/(A-eyes)*.9),fy);
float shade=p.y>A?soft(cast1,2.+(p.y-A)*.05)*smoothstep(R.y*.75,0.,p.y-A):0.;
c=cNight*.34+cBrass*.03*wood;c+=warm*lamp*.85*beam*wood*(.45+.55*seam)*(1.-.92*shade);}
c=mix(c,back*lamp,in1);
c=mix(c,vec3(.006,.005,.005)+cNight*.12,man*mix(.0,1.,smoothstep(0.,.25,man)));
c+=warm*lamp*glow*.15*smoothstep(.95,.45,halo)*smoothstep(.35,.95,man);
c+=warm*lamp*.1*glow*halo*(1.-man)*in1;
float ray=noise(vec2(atan(q.x,p.y-top-40.)*9.,T*.12));c+=warm*lamp*.05*ray*exp(-away/90.)*(1.-man*.7);
for(int L=0;L<2;L++){float n=float(L),G=34.+n*22.;vec2 m=p+vec2(sin(T*.3+n)*9.,-T*(5.+4.*n)),id=floor(m/G),h=h2(id+n*50.);
c+=warm*lamp*.55*smoothstep(1.3+n*.4,.2,length(m-(id+.15+.7*h)*G))*(.5+.5*sin(T*2.+h.x*30.))*exp(-away/60.);}
c*=1.-.62*inBox(p,W,30.);c*=1.-.6*inBox(p,N+vec4(0,0,0,24),24.);
c*=1.-.36*smoothstep(H.z*1.05,H.z*.25,length(p-H.xy))*(1.-man);
return vec4(c,1.)*smoothstep(0.,.6,T);}`

/**
 * Passing out: the sight drains from the edges with each beat, and then there is nothing. What comes back is a low smear of the room, seen from the floor.
 * P[0]: how much the head leans, the beat, the sparks before the dark, and how far up the words the sight stays. `A`: how much is seen.
 */
const DAZE = `
vec4 omen(vec2 p){
float lean=P[0].x,beat=P[0].y,snow=P[0].z,low=1.-smoothstep(.3,.75,A);
vec2 z=p/R.x,w=vec2(fbm3(z*1.5+T*.07),fbm3(z*1.5+vec2(5.,-T*.06)))-.5;
vec2 q=rot(lean)*(p-(W.xy+W.zw)*.5);q.y+=P[0].w*low;q+=w*R.x*mix(.5,.09,low);
float wide=R.x*mix(1.25,.6,low)*(1.+.5*A),tall=mix(R.y*(.12+1.25*A*A),R.y*(.015+.2*A),low)*(1.-.1*beat);
vec2 e=abs(q)/vec2(wide,tall);
float sight=exp(-pow(e.y,1.7)*1.5)*exp(-pow(e.x,2.6)*1.5)*smoothstep(.0,.16,A);
sight=mix(sight*(.62+.5*A),1.,smoothstep(.86,1.,A));
float dark=1.-clamp(sight,0.,1.);
float smear=fbm(vec2(q.x*.0045+w.y,q.y*.05+w.x*2.));
vec3 room=mix(cBrass,cBone,.35)*smoothstep(.36,.8,smear)*.2*low*sight;
float rim=dark*(1.-dark)*4.;
vec3 c=cBlood*.13*rim*(.35+.65*beat)*(1.-low*.6);
vec2 g=floor(p/1.5),h=h2(g);float at=T*(.5+h.x)+h.y*6.;
float grain=step(.93,h1(g+floor(at)*7.))*sin(3.14159*fract(at));
c+=cBone*grain*snow*.1*smoothstep(.1,.7,dark);
return vec4(c+room,clamp(max(dark,snow*grain*.1*dark),0.,1.));}`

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
float on=step(.24,dies)*(dies>.68?step(.35,fract(sin(floor(T*3.)+k)*43.7)):1.)*smoothstep(-.2,1.1,ahead);
float pool=on*exp(-u*u*2.2)*2.5+.36;
if(r.y>0.)pool=mix(pool,.62,.8*smoothstep(4.5,1.6,z));
c=c*pool*(cLamp*1.5+.15)+shine*cLamp*(on*step(r.y,0.)+step(0.,r.y));
c*=exp(-z*.2)*1.5;c=mix(c,cNight*.4,smoothstep(4.5,13.,z));
float out1=length(raw),turn=atan(raw.y,raw.x)*17.,lane=floor(turn),luck=h1(vec2(mod(lane,107.),6.));
float run=fract(.16/max(out1,.05)*1.6+T*(2.1+luck)+luck*7.),dash=step(.45,luck)*smoothstep(.5,.0,abs(fract(turn)-.5))*smoothstep(.55,.95,run)*smoothstep(1.,.97,run);
c+=mix(cLamp,cBone,.4)*dash*.34*smoothstep(.45,1.3,out1);
c*=1.-(.42+.2*sin(T*7.))*smoothstep(.75,2.1,out1);
c=min(c,1.);c*=mix(1.,.36,words(p));
return vec4(c,1.)*smoothstep(0.,.7,T);}`

/** Somebody laughed all over the page, and drew it: a grin in lipstick and chalk that says the same again and again. In M: the red and the chalk. */
const GRIN = `
vec4 omen(vec2 p){
float fit=smoothstep(-.25,.6,sin(T*1.15)),ha=abs(sin(T*9.2))*fit;
vec2 w=p+(vec2(noise(p/9.),noise(p/9.+30.))-.5)*1.6;
vec2 m=texture2D(M,w/R).rg;
float lane=floor(p.x/6.),run=h1(vec2(lane,8.)),mid=1.-abs(fract(p.x/6.)*2.-1.),drip=0.;
if(run>.66)for(int i=1;i<24;i++)drip=max(drip,texture2D(M,(p-vec2(0,float(i)*3.*run))/R).r*(1.-float(i)*.03));
drip*=smoothstep(.2,.7,mid)*smoothstep(1.,5.,T);
float grain=noise(p/1.7),dry=noise(p/4.3);
vec2 e=min(p,R-p);float edge=min(e.x,e.y)/(R.x*.5),wall=fbm(p/62.);
vec4 o=vec4(mix(cNight*.5,cDeep*1.5,wall),1.)*.86;
o.rgb+=cBlood*(.34+.3*ha)*smoothstep(.62,0.,edge)*(.4+wall);
float smear=0.;for(int i=1;i<5;i++)smear+=texture2D(M,(p-vec2(float(i)*7.,float(i)*-2.5))/R).r;
o=lay(o,vec4(cBlood*1.2,1.)*smear*.11*(.4+dry));
float chalk=m.g*smoothstep(.22,.62,grain+.42*m.g+.18*dry);
o=lay(o,vec4(cBone*(.7+.25*wall),1.)*chalk*(.5+.3*wall)*(1.-.75*words(p)));
float red=smoothstep(.2,.7,max(m.r*(.72+.5*dry+.25*grain),drip*.9));
vec3 rc=mix(cBlood*1.35,cBlood*2.1+cRose*.1,dry);rc=mix(rc,cBlood*.8,drip*.5*(1.-m.r));
rc+=cRose*.1*smoothstep(.62,.8,grain)*m.r*dry;
o=lay(o,vec4(rc,1.)*red*.97*(1.-.6*words(p)));
return o*smoothstep(0.,.5,T);}`

/** A sheet that hangs before the page, and something behind it. Nobody sees what it is: each one is afraid of another thing. */
const VEIL = `
float amount(){float k=mod(T+2.5,11.);return .5*smoothstep(0.,4.,k)+.62*smoothstep(6.6,8.6,k)*(1.+.05*sin(T*31.))-1.12*smoothstep(9.7,9.82,k);}
vec2 there(){float n=floor((T+2.5)/11.);vec2 h=h2(vec2(n,8.));
return vec2(R.x*(.5+(h.x-.5)*.3+.1*sin(T*.37+n)),mix(R.y*.8,H.y+H.z*.75,.35*smoothstep(0.,6.,mod(T+2.5,11.))+.65*smoothstep(6.6,9.,mod(T+2.5,11.))));}
float behind(vec2 p,vec2 c,float much){
vec2 q=(p-c)/R.x;q.x+=.05*sin(q.y*7.+T*.5);
float v=.95*exp(-dot(q*vec2(2.7,1.7),q*vec2(2.7,1.7)))+.45*exp(-pow(length((q-vec2(.05*sin(T*.3),.45))*vec2(2.,1.3)),2.));
for(int i=0;i<7;i++){float k=float(i),turn=k*2.4+.5*sin(T*.19+k),push=pow(.5+.5*sin(T*(.5+.13*k)+k*2.1),3.);
vec2 t=vec2(cos(turn)*(.17+.035*k),sin(turn)*(.15+.045*k));t+=.035*vec2(sin(T*.6+k*3.),cos(T*.5+k));
float d=length((q-t)*vec2(1.,.8));v+=push*(.5*exp(-d*13.)+.12*exp(-d*5.));}
return v*much;}
float shadow(vec2 p,vec2 c,float much){
vec2 q=(p-c)/R.x;q+=(vec2(noise(p/46.+vec2(0,T*.16)),noise(p/46.+vec2(9.,T*.13)))-.5)*.17;
float d=length((q-vec2(0,.12))*vec2(1.25,.8))-.2;d=melt(d,length((q-vec2(.03*sin(T*.4),-.16))*vec2(1.,.85))-.115,.1);
for(int i=0;i<9;i++){float k=float(i),s=k<4.5?-1.:1.,span=.25+.5*h1(vec2(k,3.)),n=mod(k,4.5),up=-.95+n*.52+.13*sin(T*(.23+.05*k)+k*2.);
vec2 a=vec2(s*.1,-.02+n*.06),j=a+vec2(s*cos(up),sin(up))*(.2+.03*n)*span;float low=up+1.25+.35*sin(T*.31+k*1.7);vec2 e=j+vec2(s*cos(low),sin(low))*.27*span;
d=melt(d,min(limb(q,a,j,.05,.035),limb(q,j,e,.035,.018)),.1);}
float soft=mix(.16,.022,smoothstep(.2,1.05,much));return smoothstep(soft,-soft*.7,d)*smoothstep(.02,.45,much);}
float cloth(vec2 p,vec2 c,float much,out float b){
b=behind(p,c,much);
float tight=clamp(b*1.1,0.,.93);vec2 d=(p-c)/R.x;
float x=p.x+20.*noise(vec2(p.x/90.,p.y/260.))+7.*sin(p.y*.007+T*.45)+d.x*b*-26.;
float f=pow(.5+.5*sin(x*.092+2.2*noise(vec2(x/70.,1.))),1.5)*13.+sin(x*.23+p.y*.006)*2.6+noise(vec2(x/7.,p.y/90.))*3.;
float pull=sin(atan(d.y,d.x)*13.+4.*noise(p/60.))*exp(-abs(b-.3)*7.)*4.5*smoothstep(.16,.4,length(d));
return f*(1.-tight)+b*58.+pull;}
vec4 omen(vec2 p){
float much=amount(),b,b1,b2;vec2 c=there();
float h=cloth(p,c,much,b),hx=cloth(p+vec2(1.5,0),c,much,b1),hy=cloth(p+vec2(0,1.5),c,much,b2);
vec3 n=normalize(vec3((h-hx)/1.5,(h-hy)/1.5,1.05));
float key=max(dot(n,normalize(vec3(-.6,-.56,.56))),0.),rim=max(dot(n,normalize(vec3(.85,.25,.2))),0.);
float weave=.9+.2*noise(p*vec2(1.3,.7))*noise(p*vec2(.6,1.6)),stain=fbm(p/130.);
vec3 linen=mix(vec3(.56,.58,.5),cBone*.72,.35)*(.62+.55*stain)*weave;
float heart=mod(T*1.15,1.),beat=exp(-heart*9.)+.7*exp(-abs(heart-.27)*16.);
vec3 col=linen*(.035+1.45*pow(key,1.7))+vec3(.2,.25,.23)*rim*rim*.55;
col*=mix(1.,.5+.5*smoothstep(0.,13.,h),1.-clamp(b*1.4,0.,1.));
col*=1.-.93*shadow(p,c,much);
vec2 v=(p-H.xy-vec2(0,H.z*.4))/vec2(R.x*.62,R.x*.95);
float tunnel=length(v)+.1*beat+.12*much;
col*=1.-.94*smoothstep(.55,1.55,tunnel);
col*=1.-.5*max(inBox(p,N,80.),inBox(p,W,120.));col*=1.-.42*smoothstep(.55,.25,length((p-H.xy)*vec2(.8,1.))/H.z);
return vec4(col,1.)*smoothstep(0.,1.2,T);}`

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
float quiet=1.-.88*smoothstep(.62,.4,length(q*vec2(.8,1.)/H.z));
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

export const OMEN_SHADERS: readonly string[] = [FOG, NERVES, SPLASH, EYES, SHADE, DAZE, HALL, GRIN, VEIL, BOARD].map((source) => COMMON + source)
