/**
 * The closed book, and how it opens: a cover of leather and brass that turns, and sheets that bend over the page.
 * It is drawn by the graphics chip in a canvas over the page of the tome. Without WebGL, the cover of the style sheet stays.
 * As the rest of the page, it uses nothing from outside itself but the browser.
 */
export interface Book {
  open: () => void
  close: () => void
}

/** Pictures in WebP. */
export interface BookArt {
  leather: string
  tooling: string
}

export function createBook({ leather, tooling }: BookArt): Book {
  type Vec3 = [number, number, number]
  /** Three numbers of place, three of where it looks at, two of the picture. */
  type Mesh = { data: Float32Array; kind: number }

  const VERTEX = `attribute vec3 at,face;attribute vec2 uv;uniform vec3 C,G;uniform vec2 V,A;uniform float H,D;varying vec3 vP,vN;varying vec2 vU;
void main(){vec3 p=at,n=face;float c=cos(H),s=sin(H);p=vec3(p.x*c-p.z*s,p.y,p.z*c+p.x*s);n=vec3(n.x*c-n.z*s,n.y,n.z*c+n.x*s);
vec2 a=cos(G.xy),b=sin(G.xy);p-=vec3(A.xy*.5,0);p=vec3(p.x*a.x+p.z*b.x,p.y,p.z*a.x-p.x*b.x);p=vec3(p.x,p.y*a.y-p.z*b.y,p.z*a.y+p.y*b.y)*C.z;p.z-=G.z;
n=vec3(n.x*a.x+n.z*b.x,n.y,n.z*a.x-n.x*b.x);n=vec3(n.x,n.y*a.y-n.z*b.y,n.z*a.y+n.y*b.y);
vP=p;vN=n;vU=uv;float w=(D-p.z)/D;gl_Position=vec4((C.xy*w+p.xy)/V*2.-w,-p.z/4000.*w,w);gl_Position.y*=-1.;}`
  const FRAGMENT = `precision highp float;varying vec3 vP,vN;varying vec2 vU;uniform vec2 B;uniform vec3 L,Q,O[6],cPage;uniform float K,E,D,T;uniform sampler2D tHide,tArt,tPaper,tInk;
float h1(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.7);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fbm(vec2 p){return .5*noise(p)+.3*noise(p*2.1+7.)+.2*noise(p*4.3+3.);}
float hide(vec2 p){return texture2D(tHide,(p/B-.5)*.94+.5).r;}
vec3 art(vec2 p){return texture2D(tArt,p/B).rgb;}
float edge(vec2 p){vec2 d=min(p,B-p);return min(d.x,d.y);}
float gloom(vec2 p){float v=1.;for(int i=0;i<6;i++){if(float(i)>=E)break;vec3 o=O[i];if(o.z<=0.)continue;float soft=9.+o.y*.55;v*=1.-o.z*(1.-smoothstep(o.x-soft*.35,o.x+soft,p.x+(p.y-B.y*.5)*.04));}return v;}
vec3 lamp(vec3 n,vec3 base,float shine,float gloss,float metal){
vec3 l=L-vP,e=normalize(vec3(0,0,D)-vP);float far=length(l);l/=far;float power=min(1.45,pow(760./max(far,1.),1.7));
float d=max(dot(n,l),0.);vec3 h=normalize(l+e);vec3 warm=vec3(1.,.8,.55)*power,cool=vec3(.2,.29,.33);
vec3 c=base*(warm*d*(1.-.6*metal)*1.5+cool*(.4+.35*n.z));
c+=mix(vec3(1.,.86,.68),base*2.1,metal)*warm*pow(max(dot(n,h),0.),gloss)*shine;
float room=.5+.5*dot(reflect(-e,n),normalize(vec3(.5,-.8,.35)));c+=base*metal*(.24+1.05*room*room*room)*vec3(1.,.88,.7);return c;}
void main(){vec2 p=vU;vec3 n=normalize(vN),c;
if(K<.5){
float x=hide(p),r=edge(p);vec3 a=art(p);
vec2 g=vec2(hide(p+vec2(1.1,0))-hide(p-vec2(1.1,0)),hide(p+vec2(0,1.1))-hide(p-vec2(0,1.1)))*.75;
vec2 t=vec2(0);for(int i=1;i<3;i++){float k=float(i)*1.15;t+=vec2(art(p+vec2(k,0)).g-art(p-vec2(k,0)).g,art(p+vec2(0,k)).g-art(p-vec2(0,k)).g);}
vec2 lean=vec2(-(1.-smoothstep(0.,8.,p.x))+smoothstep(B.x-8.,B.x,p.x),-(1.-smoothstep(0.,8.,p.y))+smoothstep(B.y-8.,B.y,p.y));
float j=(p.x-B.x*.085)/5.;lean.x+=1.1*j*exp(-j*j);float groove=exp(-j*j*.7);
vec2 swell=(p/B-.5)*.1;
vec2 q=p-Q.xy;float o=length(q)/Q.z,medal=a.b;
float gold=a.r*mix(1.,smoothstep(.95,.5,x+.35*fbm(p/7.)-.12)*smoothstep(.16,.42,fbm(p/24.+4.)+.12),smoothstep(.47,.4,a.g));
vec3 m=normalize(vec3(-g*(1.-.7*max(gold,medal))-t*mix(1.5,1.9,medal)+lean*.75+swell,1.));
m=normalize(vec3(n.xy+m.xy,n.z*m.z));
float wear=smoothstep(26.,0.,r+18.*fbm(p/13.)-6.)*.8+smoothstep(.62,.95,x)*.24;
vec3 skin=mix(vec3(.045,.015,.012),vec3(.2,.066,.04),smoothstep(.08,.85,x*.75+.4*fbm(p/60.)-.06));
skin=mix(skin,vec3(.33,.19,.115)*(.5+.6*x),clamp(wear,0.,1.)*.62);skin*=1.-.62*groove;
float low=1.-smoothstep(.36,.62,a.g);skin*=1.-.45*low*(1.-a.r);
vec3 brass=mix(vec3(.5,.33,.15),vec3(.66,.47,.24),fbm(p/17.));brass=mix(brass,vec3(.13,.13,.09),smoothstep(.5,.2,a.g)*.85);brass=mix(brass,vec3(.2,.27,.2),smoothstep(.62,.8,fbm(p/11.+30.))*.4);
vec3 foil=vec3(.72,.5,.22)*(.7+.5*fbm(p/9.))*(1.+.5*smoothstep(.4,.47,a.g));
c=lamp(m,skin,.13+.24*x,26.,0.);c=mix(c,lamp(m,foil,.4,22.,.8),gold*.94);c=mix(c,lamp(m,brass,.75,34.,1.),medal);
float ring=smoothstep(0.,5.,length(q)-Q.z)*smoothstep(15.,3.,length(q-vec2(2,5))-Q.z);c*=1.-.55*ring*(1.-medal);
c*=.5+.5*smoothstep(0.,2.2,r);
}else if(K<1.5){
if(dot(n,vec3(0,0,D)-vP)<0.)n=-n;
vec3 s=texture2D(tPaper,p/B).rgb;c=cPage*s;
bool isBack=vN.z<0.;vec2 q=clamp(p/B,0.,1.);float side=mod(T,2.);
float ink=texture2D(tInk,vec2((q.x+side)*.5,q.y)).a,through=texture2D(tInk,vec2((1.-q.x+1.-side)*.5,q.y)).a;
if(isBack){float k=ink;ink=through;through=k;}
c=mix(c,vec3(.15,.085,.045),ink*(.74+.22*fbm(p/5.)));c*=1.-.1*through;
c*=vec3(1.08,.98,.84)*(.62+.38*smoothstep(0.,56.,p.x));vec3 l=normalize(L-vP);float d=abs(dot(n,l));
c*=.34+.8*d;c+=cPage*vec3(1.,.72,.42)*.16*pow(1.-abs(n.z),2.);c*=gloom(p);
}else if(K<2.5){
float leafs=noise(vec2(p.y*1.7,floor(p.x*.04)))*.5+.5*noise(vec2(p.y*.8,p.x*.013));c=mix(vec3(.26,.17,.1),vec3(.85,.7,.48),leafs);c=(lamp(n,c*.8,0.,9.,0.)+c*vec3(.34,.27,.18))*smoothstep(0.,8.,p.y);
}else if(K<3.5){
float x=texture2D(tHide,p/300.).r;c=lamp(n,mix(vec3(.05,.018,.012),vec3(.2,.075,.045),x),.12,18.,0.);
}else if(K<4.5){float dark=1.-gloom(p);gl_FragColor=vec4(0,0,0,dark);return;
}else if(K<5.5){
vec3 s=texture2D(tPaper,p.yx/B.yx).rgb;float vein=abs(fbm(p/34.+2.*fbm(p/50.))-.5);c=mix(vec3(.13,.035,.03),vec3(.27,.17,.1),smoothstep(.0,.13,vein))*s;c=mix(c,vec3(.1,.035,.025),step(edge(p),11.));c=lamp(n,c,.05,9.,0.);
}else{vec2 q=(p-.5)*2.;float b=smoothstep(1.,.62,max(abs(q.x),abs(q.y)));gl_FragColor=vec4(0,0,0,b*.7);return;}
c=c/(1.+.22*c);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(.88)),1.);}`

  const EYE_AT = 1700
  /** How thick the sheets and the boards are. */
  const BLOCK = 42
  const BOARD = 7
  const COLUMNS = 26
  /** Seconds: when the cover starts to turn and how long it takes, and the same for each sheet. */
  const COVER = [0.42, 1.55]
  const SHEETS = [[1.08, 0.95], [1.27, 0.88], [1.5, 0.92], [1.78, 1.05]] as const
  const END = 3.2
  /** Seconds that what is left of the cover takes to vanish, at the end. */
  const VANISH = 0.45
  const CLOSE_S = 1.5
  const FRAME_MS = 1000 / 30

  const root = document.documentElement
  const leaf = document.querySelector<HTMLElement>('.leaf')!
  const plate = document.getElementById('plate')!
  const intro = document.querySelector<HTMLElement>('.intro')!
  const action = document.querySelector<HTMLElement>('.action')!
  const canvas = document.getElementById('book') as HTMLCanvasElement
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches

  let gl: WebGLRenderingContext | null = null
  let program: WebGLProgram | null = null
  let buffer: WebGLBuffer | null = null
  const places = new Map<string, WebGLUniformLocation | null>()
  let hideImage: HTMLImageElement | null = null
  let toolImage: HTMLImageElement | null = null
  let paperImage: HTMLImageElement | null = null
  let isReady = false
  let request = 0
  let last = 0
  let clock = 0
  /** Where it is between closed and open, in seconds, and to which side it goes. */
  let moment = 0
  let way: 1 | 0 | -1 = 0
  let width = 0
  let height = 0
  /** How much of the height is not there while it is closed. */
  let spare = 0
  /** Where the leaf begins in the window. */
  let left = 0
  let top = 0
  let medal: Vec3 = [0, 0, 1]
  let meshes: Mesh[] = []
  /** Where the light of who looks is: it follows the finger. */
  const glance = { x: 0, y: 0, toX: 0, toY: 0 }

  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const ease = (value: number) => { const v = clamp(value); return v * v * v * (v * (v * 6 - 15) + 10) }
  /** A heavy thing: slow to leave, and it does not stop at once. */
  const heavy = (value: number) => { const v = clamp(value); return v < 0.5 ? 4 * v * v * v : 1 - (2 - 2 * v) ** 2.4 / 2 }
  const at = (name: string) => {
    if (!places.has(name)) places.set(name, gl!.getUniformLocation(program!, name))
    return places.get(name) ?? null
  }
  const load = async (source: string) => {
    const image = new Image()
    image.src = source
    await image.decode()
    return image
  }

  /** Four corners, in turn, as two triangles. */
  const quad = (corners: Vec3[], face: Vec3, uv: [number, number][]) => [0, 1, 2, 0, 2, 3].flatMap((i) => [...corners[i], ...face, ...uv[i]])
  /** A box without its front and its back. The picture goes along the side, and from the front to the back. */
  const sides = (x0: number, y0: number, x1: number, y1: number, front: number, back: number) => {
    const deep = front - back
    const side = (ax: number, ay: number, bx: number, by: number, face: Vec3) => {
      const long = Math.hypot(bx - ax, by - ay)
      return quad([[ax, ay, front], [bx, by, front], [bx, by, back], [ax, ay, back]], face, [[0, 0], [long, 0], [long, deep], [0, deep]])
    }
    return [...side(x1, y0, x1, y1, [1, 0, 0]), ...side(x0, y1, x1, y1, [0, 1, 0]), ...side(x0, y0, x1, y0, [0, -1, 0]), ...side(x0, y0, x0, y1, [-1, 0, 0])]
  }
  const build = () => {
    const [w, h] = [width + 5, height + 5]
    const flat = (z: number, face: number) => quad([[0, -5, z], [w, -5, z], [w, h, z], [0, h, z]], [0, 0, face], [[0, 0], [w, 0], [w, h + 5], [0, h + 5]])
    const mesh = (kind: number, data: number[]): Mesh => ({ kind, data: new Float32Array(data) })
    const [ground, wide] = [-BLOCK - BOARD - 1, 34]
    meshes = [
      mesh(6, quad([[-wide, -wide, ground], [w + wide, -wide, ground], [w + wide, h + wide * 1.6, ground], [-wide, h + wide * 1.6, ground]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]])),
      mesh(3, sides(0, -5, w, h, -BLOCK, -BLOCK - BOARD)),
      mesh(3, flat(-BLOCK, 1)),
      mesh(2, sides(4, 1, width - 1, height - 1, 0, -BLOCK)),
      mesh(4, quad([[0, 0, 0.4], [width, 0, 0.4], [width, height, 0.4], [0, height, 0.4]], [0, 0, 1], [[0, 0], [width, 0], [width, height], [0, height]])),
      mesh(3, sides(0, -5, w, h, 2 + BOARD, 2)),
      mesh(5, flat(2, -1)),
      mesh(0, flat(2 + BOARD, 1))
    ]
  }

  /** What is on the leather. Red: gold leaf. Green: height. Blue: brass. */
  const engrave = () => {
    const sheet = document.createElement('canvas')
    const pen = sheet.getContext('2d')!
    const [w, h] = [width + 5, height + 10]
    const scale = Math.min(2, Math.max(1.5, devicePixelRatio || 1))
    sheet.width = Math.round(w * scale)
    sheet.height = Math.round(h * scale)
    pen.scale(scale, scale)
    pen.fillStyle = 'rgb(0 128 0)'
    pen.fillRect(0, 0, w, h)
    const from = leaf.getBoundingClientRect()
    const boxOf = (node: Element) => {
      const box = node.getBoundingClientRect()
      const longer = height / from.height
      return { x: box.left - from.left + box.width / 2, y: (box.top - from.top + box.height / 2) * longer + 5, w: box.width, h: box.height }
    }

    // The gold is pressed: lower than the leather
    const GOLD = 'rgb(255 78 0)'
    const x0 = w * 0.085 + 15
    const frame = [x0, 17, w - 16, h - 17]
    const rule = (inset: number, size: number) => {
      pen.strokeStyle = GOLD
      pen.lineWidth = size
      pen.strokeRect(frame[0] + inset, frame[1] + inset, frame[2] - frame[0] - 2 * inset, frame[3] - frame[1] - 2 * inset)
    }
    rule(0, 2.4)
    rule(5, 0.9)
    const size = toolImage!.height
    /** One of the two drawings in the colors that the shader reads. */
    const tool = (index: number, isGold: boolean) => {
      const cut = document.createElement('canvas')
      cut.width = cut.height = size
      const ink = cut.getContext('2d')!
      ink.drawImage(toolImage!, -index * size, 0)
      const dots = ink.getImageData(0, 0, size, size)
      for (let i = 0; i < dots.data.length; i += 4) {
        const tall = dots.data[i]
        dots.data.set(isGold ? [255, 40 + tall * 0.34, 0, clamp(tall / 80) * 255] : [0, 60 + tall * 0.76, 255, clamp(tall / 80) * 255], i)
      }
      ink.putImageData(dots, 0, 0)
      return cut
    }
    const corner = tool(0, true)
    const reach = Math.min(w * 0.3, h * 0.2)
    for (const [cx, cy, sx, sy] of [[frame[0], frame[3], 1, 1], [frame[2], frame[3], -1, 1], [frame[0], frame[1], 1, -1], [frame[2], frame[1], -1, -1]]) {
      pen.save()
      pen.translate(cx + sx * 9, cy - sy * 9)
      pen.scale(sx * reach / size, sy * reach / size)
      pen.drawImage(corner, 0, -size * 0.94)
      pen.restore()
    }

    const emblem = boxOf(document.getElementById('emblem')!)
    const middle = (frame[0] + frame[2]) / 2
    const r = Math.min(emblem.w * 0.4, emblem.h * 0.4)
    medal = [middle, emblem.y, r]
    pen.save()
    pen.translate(middle, emblem.y)
    // Around the medal, the marks of a mind
    for (let i = 0; i < 99; i++) {
      const angle = (i + 0.5) / 99 * 2 * Math.PI
      const long = (i + 1) % 10 === 0 ? 1.27 : 1.19
      pen.strokeStyle = GOLD
      pen.lineWidth = r / 62
      pen.beginPath()
      pen.moveTo(Math.sin(angle) * r * 1.09, -Math.cos(angle) * r * 1.09)
      pen.lineTo(Math.sin(angle) * r * long, -Math.cos(angle) * r * long)
      pen.stroke()
    }
    const disc = (radius: number, green: number) => {
      pen.fillStyle = `rgb(0 ${green} 255)`
      pen.beginPath()
      pen.arc(0, 0, radius, 0, 2 * Math.PI)
      pen.fill()
    }
    // A thick rim, a channel with beads, and the bottom where the thing is
    for (const [radius, green] of [[1, 120], [0.985, 190], [0.965, 225], [0.92, 235], [0.9, 190], [0.885, 90]]) disc(r * radius, green)
    for (let i = 0; i < 48; i++) {
      const angle = i / 48 * 2 * Math.PI
      const [bx, by] = [Math.cos(angle) * r * 0.845, Math.sin(angle) * r * 0.845]
      const bead = pen.createRadialGradient(bx, by, 0, bx, by, r * 0.04)
      bead.addColorStop(0, 'rgb(0 235 255)')
      bead.addColorStop(0.6, 'rgb(0 190 255)')
      bead.addColorStop(1, 'rgb(0 90 255)')
      pen.fillStyle = bead
      pen.beginPath()
      pen.arc(bx, by, r * 0.04, 0, 2 * Math.PI)
      pen.fill()
    }
    for (const [radius, green] of [[0.8, 185], [0.77, 200], [0.75, 70]]) disc(r * radius, green)
    // Rays behind it, as in an eclipse
    for (let i = 0; i < 72; i++) {
      const angle = i / 72 * 2 * Math.PI
      pen.strokeStyle = 'rgb(0 112 255)'
      pen.lineWidth = r * 0.018
      pen.beginPath()
      pen.moveTo(Math.sin(angle) * r * 0.3, -Math.cos(angle) * r * 0.3)
      pen.lineTo(Math.sin(angle) * r * 0.73, -Math.cos(angle) * r * 0.73)
      pen.stroke()
    }
    pen.beginPath()
    pen.arc(0, 0, r * 0.75, 0, 2 * Math.PI)
    pen.clip()
    pen.drawImage(tool(1, false), -r * 0.75, -r * 0.75, r * 1.5, r * 1.5)
    pen.restore()

    // Heads of nails that keep the boards together
    for (const nx of [frame[0], frame[2]]) for (const ny of [frame[1], frame[3]]) {
      const nail = pen.createRadialGradient(nx, ny, 0, nx, ny, 7)
      nail.addColorStop(0, 'rgb(0 250 255)')
      nail.addColorStop(0.55, 'rgb(0 215 255)')
      nail.addColorStop(1, 'rgb(0 120 255)')
      pen.fillStyle = nail
      pen.beginPath()
      pen.arc(nx, ny, 7, 0, 2 * Math.PI)
      pen.fill()
    }

    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    const write = (node: HTMLElement, color: string, limit: number) => {
      const style = getComputedStyle(node)
      const box = boxOf(node)
      const tall = parseFloat(style.lineHeight)
      pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      pen.fillStyle = color
      const lines: string[] = []
      for (const word of node.textContent.split(' ')) {
        const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word
        if (lines.length && pen.measureText(longer).width <= limit) lines[lines.length - 1] = longer
        else lines.push(word)
      }
      lines.forEach((line, i) => {
        // A name without spaces is made to fit
        const long = Math.min(limit, pen.measureText(line).width)
        pen.fillText(line, middle, box.y + (i - (lines.length - 1) / 2) * tall, long + 1)
      })
    }
    const room = frame[2] - frame[0] - 34
    write(plate, 'rgb(255 70 0)', room)
    // In a phone that lies down there is no place for it
    if (h > 260) write(intro, 'rgb(225 95 0)', room - 16)
    return sheet
  }

  /** Two pages of a language that nobody speaks, with what somebody drew between the lines. */
  const print = () => {
    const sheet = document.createElement('canvas')
    const pen = sheet.getContext('2d')!
    const scale = 1.5
    sheet.width = Math.round(width * 2 * scale)
    sheet.height = Math.round(height * scale)
    pen.scale(scale, scale)
    // The same words each time: it is the same book
    let seed = 7
    const any = (n: number) => {
      seed = (seed * 16807) % 2147483647
      return seed % n
    }
    const parts = ['ia', 'ngo', 'th', 'ul', 'yr', 'og', 'sha', 'ph', 'lu', 'nyth', 'ae', 'gha', 'vor', 'um', 'zhe', 'ith', 'oth', 'qua', 'el', 'ur']
    const word = () => Array.from({ length: 1 + any(3) }, () => parts[any(parts.length)]).join('')
    const family = getComputedStyle(plate).fontFamily
    const size = toolImage!.height
    for (const page of [0, 1]) {
      const [from, to] = [page * width + 40, (page + 1) * width - 30]
      const middle = (from + to) / 2
      pen.fillStyle = 'rgb(0 0 0)'
      pen.textAlign = 'center'
      pen.font = `italic 15px ${family}`
      pen.fillText(`${word()} ${word()}`, middle, 44)
      pen.fillRect(from, 53, to - from, 0.8)
      pen.textAlign = 'left'
      const [picture, tall] = page ? [height * 0.3, (to - from) * 0.74] : [height * 2, 0]
      const cap = page ? 0 : 1
      if (cap) {
        pen.font = `72px ${family}`
        pen.fillText('Y', from, 118)
      }
      if (tall) {
        pen.drawImage(toolImage!, size, 0, size, size, middle - tall / 2, picture, tall, tall)
        // White was high: here it has to be ink only where the drawing is
        const box = [Math.round((middle - tall / 2) * scale), Math.round(picture * scale), Math.round(tall * scale)] as const
        const dots = pen.getImageData(box[0], box[1], box[2], box[2])
        for (let i = 0; i < dots.data.length; i += 4) {
          const high = dots.data[i]
          const line = Math.floor(i / 4 / box[2]) % 4 < 2 ? 1 : 0.35
          dots.data[i + 3] = high < 40 ? 0 : Math.min(255, (290 - high) * 1.9 * line)
        }
        pen.putImageData(dots, box[0], box[1])
        pen.font = `italic 14px ${family}`
        pen.textAlign = 'center'
        pen.fillText(`${word()} ${word()} ${word()}`, middle, picture + tall + 20)
        pen.textAlign = 'left'
      }
      pen.font = `16px ${family}`
      for (let y = 76; y < height - 46; y += 20) {
        if (y > picture - 16 && y < picture + tall + 36) continue
        const start = cap && y < 124 ? from + 56 : from
        const words = [word()]
        while (pen.measureText(`${words.join(' ')} mmmm`).width < to - start) words.push(word())
        // Both margins straight, as a printer does
        const gap = (to - start - words.reduce((sum, text) => sum + pen.measureText(text).width, 0)) / Math.max(1, words.length - 1)
        let x = start
        for (const text of words) {
          pen.fillText(text, x, y)
          x += pen.measureText(text).width + gap
        }
      }
    }
    return sheet
  }

  const hang = (unit: number, source: TexImageSource) => {
    if (!gl) return
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }
  const prepare = () => {
    const context = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true })
    if (!context) return false
    gl = context
    places.clear()
    const made = context.createProgram()
    const parts: [number, string][] = [[context.VERTEX_SHADER, VERTEX], [context.FRAGMENT_SHADER, FRAGMENT]]
    for (const [type, source] of parts) {
      const shader = context.createShader(type)!
      context.shaderSource(shader, source)
      context.compileShader(shader)
      context.attachShader(made, shader)
    }
    ;['at', 'face', 'uv'].forEach((name, i) => context.bindAttribLocation(made, i, name))
    context.linkProgram(made)
    if (!context.getProgramParameter(made, context.LINK_STATUS)) {
      if (!context.isContextLost()) console.error('[Tome]', ...(context.getAttachedShaders(made) ?? []).map((shader) => context.getShaderInfoLog(shader)))
      return false
    }
    program = made
    context.useProgram(made)
    buffer = context.createBuffer()
    context.bindBuffer(context.ARRAY_BUFFER, buffer)
    ;[3, 3, 2].forEach((count, i) => {
      context.enableVertexAttribArray(i)
      context.vertexAttribPointer(i, count, context.FLOAT, false, 32, [0, 12, 24][i])
    })
    context.enable(context.DEPTH_TEST)
    context.depthFunc(context.LEQUAL)
    context.enable(context.BLEND)
    context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA)
    ;['tHide', 'tArt', 'tPaper', 'tInk'].forEach((name, i) => context.uniform1i(at(name), i))
    return true
  }
  const measure = () => {
    if (!gl) return
    const box = leaf.getBoundingClientRect()
    // Closed, a button takes part of the place that the page will have
    spare = root.dataset.opened === undefined ? action.offsetHeight : spare
    width = box.width
    height = box.height + (root.dataset.opened === undefined ? spare : 0)
    left = box.left
    top = box.top
    const scale = Math.min(2, devicePixelRatio || 1)
    canvas.width = Math.round(innerWidth * scale)
    canvas.height = Math.round(innerHeight * scale)
    gl.viewport(0, 0, canvas.width, canvas.height)
    build()
    hang(0, hideImage!)
    hang(1, engrave())
    hang(2, paperImage!)
    hang(3, print())
  }

  /** A sheet that somebody turns by the free side: the root goes first, and the air holds the rest. */
  const bend = (progress: number, lift: number): { mesh: Mesh; tip: Vec3 } => {
    const step = width / COLUMNS
    const base = Math.PI * ease(progress * 1.28)
    const tip = Math.PI * ease(progress * 1.28 - 0.28)
    const places: { x: number; z: number; angle: number }[] = []
    let [x, z] = [0, lift]
    for (let i = 0; i <= COLUMNS; i++) {
      const k = i / COLUMNS
      const angle = base + (tip - base) * Math.sin(k * Math.PI / 2) + 0.16 * Math.sin(k * Math.PI) * Math.sin(progress * Math.PI)
      places.push({ x, z, angle })
      x += Math.cos(angle) * step
      z += Math.sin(angle) * step
    }
    const data = places.slice(1).flatMap((b, i) => {
      const a = places[i]
      const corner = ({ x: px, z: pz, angle }: typeof a, u: number, y: number) => [px, y, pz, -Math.sin(angle), 0, Math.cos(angle), u, y]
      const [u, v] = [i * step, (i + 1) * step]
      const [p, q, r, s] = [corner(a, u, 0), corner(b, v, 0), corner(b, v, height), corner(a, u, height)]
      return [...p, ...q, ...r, ...p, ...r, ...s]
    })
    const end = places[COLUMNS]
    return { mesh: { kind: 1, data: new Float32Array(data) }, tip: [end.x, end.z, 0] }
  }

  const paint = () => {
    if (!gl || !program) return
    const context = gl
    const closed = 1 - ease(moment / 0.62)
    const turn = heavy((moment - COVER[0]) / COVER[1]) * Math.PI * 0.94
    const sway = isStill ? 0 : 1
    glance.x += (glance.toX - glance.x) * 0.09
    glance.y += (glance.toY - glance.y) * 0.09
    // It moves a little, as in the hand of somebody
    const yaw = closed * (-0.21 + sway * 0.022 * Math.sin(clock * 0.7) + glance.x * 0.12)
    const pitch = closed * (0.1 + sway * 0.014 * Math.sin(clock * 0.53 + 1) - glance.y * 0.08)
    const isLifted = moment > 0.62
    root.toggleAttribute('data-lifted', isLifted)

    const sheets = SHEETS.map(([from, long], i) => {
      const progress = (moment - from) / long
      return progress >= 1 || moment < COVER[0] || way < 0 ? null : bend(clamp(progress), 1.6 - i * 0.3)
    })
    const shadows = [[(width + 5) * Math.cos(turn), (width + 5) * Math.sin(turn), turn < 2 ? 0.8 * clamp((2 - turn) * 2) : 0], ...sheets.map((sheet, i) => {
      if (!sheet) return [0, 0, 0]
      const isMoving = moment > SHEETS[i][0]
      return [sheet.tip[0], Math.max(0, sheet.tip[1]), isMoving ? 0.42 * clamp(sheet.tip[1] / 40) : 0]
    })]
    context.clearColor(0, 0, 0, 0)
    context.clear(context.COLOR_BUFFER_BIT | context.DEPTH_BUFFER_BIT)
    canvas.style.opacity = String(clamp((END - moment) / VANISH))
    const flicker = isStill ? 0 : Math.sin(clock * 9.1) * Math.sin(clock * 5.3) * 0.5 + Math.sin(clock * 2.3) * 0.5
    context.uniform3f(at('C'), left + width / 2, top + (height - spare * closed) / 2, 1 - spare / height * closed)
    context.uniform2f(at('A'), width, height)
    context.uniform2f(at('V'), innerWidth, innerHeight)
    context.uniform3f(at('L'), -width * 0.34 + glance.x * width * 0.8 + flicker * 7, -height * 0.4 + glance.y * height * 0.5 + flicker * 5, 520 + flicker * 26)
    context.uniform3f(at('Q'), ...medal)
    context.uniform1f(at('D'), EYE_AT)
    context.uniform3f(at('G'), yaw, pitch, closed * 60)
    context.uniform3fv(at('O'), new Float32Array([...shadows, [0, 0, 0]].flat()))
    const [red, green, blue] = (getComputedStyle(leaf).backgroundColor.match(/[\d.]+/g) ?? []).map((part) => Number(part) / 255)
    context.uniform3f(at('cPage'), red, green, blue)

    // The places of the leaf are its own: the picture is in the window
    const draw = ({ kind, data }: Mesh, angle: number, above: number) => {
      context.uniform1f(at('K'), kind)
      context.uniform1f(at('E'), above)
      context.uniform1f(at('T'), above)
      context.uniform1f(at('H'), angle)
      if (kind === 1 || kind === 4) context.uniform2f(at('B'), width, height)
      else context.uniform2f(at('B'), width + 5, height + 10)
      context.depthMask(kind !== 4 && kind !== 6)
      context.bufferData(context.ARRAY_BUFFER, data, context.DYNAMIC_DRAW)
      context.drawArrays(context.TRIANGLES, 0, data.length / 8)
    }
    const [ground, , , , shade, ...board] = meshes
    if (!isLifted) for (const mesh of [ground, ...meshes.slice(1, 4)]) draw(mesh, 0, 0)
    else draw(shade, 0, 5)
    for (let i = sheets.length - 1; i >= 0; i--) {
      const sheet = sheets[i]
      if (sheet) draw(sheet.mesh, 0, i + 1)
    }
    for (const mesh of board) draw(mesh, turn, 0)
  }
  const tick = (time: number) => {
    request = requestAnimationFrame(tick)
    // Closed, it hardly moves: fewer pictures are enough
    const passed = time - last
    if (way === 0 && passed < FRAME_MS * 0.9) return
    last = time
    const dt = Math.min(0.05, passed / 1000)
    clock += dt
    if (way > 0) moment += dt
    if (way < 0) moment -= dt * COVER_END / CLOSE_S
    if (moment <= 0 && way < 0) {
      moment = 0
      way = 0
    }
    if (moment >= END) return rest()
    paint()
  }
  const COVER_END = COVER[0] + COVER[1]
  const run = () => {
    cancelAnimationFrame(request)
    last = performance.now()
    canvas.hidden = false
    request = requestAnimationFrame(tick)
  }
  /** Open: there is only the page, and nothing to draw. */
  const rest = () => {
    cancelAnimationFrame(request)
    moment = END
    way = 0
    canvas.hidden = true
    root.setAttribute('data-lifted', '')
  }

  const begin = async () => {
    const paper = /url\("?(data:image\/webp[^")]+)/.exec(getComputedStyle(leaf, '::before').backgroundImage)
    if (!paper) return
    ;[hideImage, toolImage, paperImage] = await Promise.all([load(`data:image/webp;base64,${leather}`), load(`data:image/webp;base64,${tooling}`), load(paper[1]), document.fonts.ready])
    if (!prepare()) return
    isReady = true
    // Who was too fast opened the other cover
    if (root.dataset.opened !== undefined) return rest()
    measure()
    root.dataset.book = ''
    paint()
    if (isStill) canvas.hidden = false
    else run()
  }
  begin().catch(() => {
    // The other cover is there
  })

  addEventListener('pointermove', ({ clientX, clientY }) => {
    glance.toX = clientX / innerWidth - 0.5
    glance.toY = clientY / innerHeight - 0.5
  })
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    cancelAnimationFrame(request)
    isReady = false
    gl = null
    canvas.hidden = true
    delete root.dataset.book
  })
  new ResizeObserver(() => {
    if (!isReady || canvas.hidden || (leaf.offsetWidth === Math.round(width) && Math.abs(leaf.offsetHeight - height) < 1) || (root.dataset.opened === undefined && Math.abs(leaf.offsetHeight + action.offsetHeight - height) < 1 && leaf.offsetWidth === Math.round(width))) return
    measure()
    paint()
  }).observe(leaf)

  return {
    open: () => {
      if (!isReady || root.dataset.book === undefined) return
      if (isStill) return rest()
      // The button left, and the leaf is taller
      measure()
      way = 1
      run()
    },
    close: () => {
      if (!isReady) return
      measure()
      root.dataset.book = ''
      if (isStill) {
        moment = 0
        canvas.hidden = false
        return paint()
      }
      moment = Math.min(moment, COVER_END)
      way = -1
      run()
    }
  }
}
