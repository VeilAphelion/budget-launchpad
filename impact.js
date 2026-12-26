// A single timed scene for both native viewport playback and the 4K master.
export function impact(canvas, surface, film) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: true,
    preserveDrawingBuffer: true,
  })
  if (!gl) throw Error('No WebGL2')
  function program(vertex, fragment) {
    const p = gl.createProgram()
    for (const [kind, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const s = gl.createShader(kind)
      gl.shaderSource(
        s,
        '#version 300 es\nprecision highp float;\nuniform vec2 size; uniform float time;\n' +
          code,
      )
      gl.compileShader(s)
      gl.attachShader(p, s)
      gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw Error(
        gl.getProgramInfoLog(p) +
          gl
            .getAttachedShaders(p)
            .map((s) => gl.getShaderInfoLog(s))
            .join(),
      )
    const size = gl.getUniformLocation(p, 'size'),
      time = gl.getUniformLocation(p, 'time')
    const drift = gl.getUniformLocation(p, 'wind')
    const sky = gl.getUniformLocation(p, 'sky')
    return (t, wind = t) => {
      gl.useProgram(p)
      gl.uniform2f(size, canvas.width, canvas.height)
      gl.uniform1f(time, t)
      if (drift) gl.uniform1f(drift, wind)
      if (sky)
        gl.uniform3f(
          sky,
          film ? parseFloat(film.style.width) * devicePixelRatio : 3840,
          film ? parseFloat(film.style.height) * devicePixelRatio : 2160,
          film ? film.currentTime : Math.max(0, t - 1.68),
        )
    }
  }
  const globes = program(
    `
 void main(){
   gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.);
 }`,
    `
 out vec4 pixel;
 uniform sampler2D terrain;
 uniform float wind;
 const vec3 fire=vec3(1.,.34,.083), ice=vec3(.15,.98,.82);
 mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
 float rock(vec2 uv){return textureLod(terrain,uv,0.).r;}
 vec3 planet(vec2 p,float side,float gap,float radius,float phase) {
   vec2 v=(p-vec2(side*gap,0.))/radius;
   float burstEdge=smoothstep(-.01,.094,phase);
   if(phase>-.055){
     vec2 cell=v*vec2(.31,.24);
     vec2 tear=vec2(rock(cell+.34),rock(cell.yx+.6))-.4;
     v-=burstEdge*(v*.17+tear*.66);
   }
   float r=length(v);
   if(r>2.48)return vec3(0);
   vec3 tint=side>0.?fire:ice;
   float sun=clamp(.49-side*v.x*.51,0.,1.);
   float edge=1.35/(min(size.x,size.y)*radius);
   // One full turn per idle loop. All phase terms are periodic in 2*pi.
   float t=wind*side;

   // The same rotating field drives the outer atmosphere and the ribbons
   // that cross the near hemisphere. Occlude their far half with the planet.
   vec2 belt=turn(.39*side-.08)*v;
   vec2 plane=vec2(belt.x,belt.y*3.55);
   float a=atan(plane.y,plane.x);
   float angle=a-t;
   float swirl=sin(angle*3.+.44*sin(angle*5.))*.042+sin(a*2.+t*2.)*.064;
   float orbit=length(plane)+swirl;
   float sheet=exp(-pow(abs(orbit-1.255)*3.65,2.));
   float strand=(orbit+sin(a*3.+orbit*3.+t)*.028)*142.;
   float aa=clamp(1.1-fwidth(strand)*.155,0.,1.);
   float silk=pow(.5+.5*cos(strand),4.)*aa+.14;
   float gust=.55+.26*sin(4.*angle+orbit*9.)+.18*sin(7.*angle+orbit*16.);
   float nearSide=smoothstep(-.03,.03,-plane.y);
   float front=mix(smoothstep(1.-edge,1.+edge,r),1.,nearSide);
   vec3 plume=tint*sheet*front*gust*(.25+silk*.92);
   float hot=abs(orbit-1.315-.065*sin(angle*2.));
   plume+=mix(tint,vec3(1.),.42)*exp(-hot/(edge*1.35+.005))*front*pow(.5+.5*cos(angle*2.+t),4.)*.9;

   vec2 field=turn(t+r*.37)*v;
   float gas=textureLod(terrain,.5+field*.23,2.4).r;
   float wave=sin(atan(v.y,v.x)*5.-t*2.+gas*3.);
   float corona=exp(-abs(r-1.)*(6.-2.5*wave))*(.14+gas*gas*.69);
   vec3 halo=tint*(.49*exp(-abs(r-1.)*36.)+corona)*(.21+.79*sun);
   float dissolve=1.-smoothstep(-.068,.008,phase);
   if(r>1.+edge)return (halo+plume)*dissolve;

   vec3 n=vec3(v,sqrt(max(0.,1.-r*r)));
   vec3 m=vec3(belt,n.z);
   m.yz=turn(.28)*m.yz;
   vec2 uv=vec2(atan(m.x,m.z)/6.283+.5,asin(clamp(m.y,-1.,1.))/3.1416+.5);
   uv.x+=t/6.28318530718+.06*sin(uv.y*16.+t);
   float h=mix(textureLod(terrain,uv,2.5).r,textureLod(terrain,uv,.35).r,.33);
   float narrow=textureLod(terrain,uv*vec2(1.,2.)+h*.022,.45).r;
   float latitude=uv.y+.017*sin(uv.x*18.84955592+h*2.)+.055*(h-.42)+.014*(narrow-.5);
   float cloud=.51+.22*sin(latitude*46.)+.12*sin(latitude*101.+t)+.09*sin(latitude*212.-t)+.06*cos(latitude*480.);
   cloud+=.14*(narrow-.45)+.042*sin(latitude*829.+narrow*6.);
   float day=max(0.,dot(n,normalize(vec3(-side,.26,.18))));
   float light=.115+.87*pow(day,.81);
   vec3 mist=mix(tint*.66,vec3(1.,.98,.82),smoothstep(.53,1.,cloud)*.8);
   vec3 color=mist*(.12+1.25*cloud)*light+vec3(.004,.009,.016);
   color+=tint*(.16+sun)*(.88*pow(1.-n.z,2.65)+.11*gas)*dissolve;
   color+=plume*dissolve;
   float d=length(p);
   float waveTime=max(0.,phase)*.99;
   float fracture=textureLod(terrain,v*.21+side*.37,2.3).r;
   float blast=d+.34*(fracture-.53)+.14*(h-.5)-waveTime;
   float shock=smoothstep(-.042,.046,phase);
   float cut=abs(fracture+.19*narrow-.55);
   color+=mix(tint,vec3(1.,.69,.31),.57)*exp(-cut*58.)*shock*2.4;
   color+=fire*pow(1.-smoothstep(.0,.095,cut),3.)*shock*1.2;
   color*=1.-shock*.56*smoothstep(.05,.13,cut);
   blast=mix(.5,blast,shock);
   color+=fire*exp(-abs(blast)*42.)*smoothstep(-.22,.04,phase)*1.85;
   float erosion=smoothstep(-.016,.115,phase);
   float shell=1.-smoothstep(.96-erosion*.88,1.-erosion*.35,r+erosion*(.76-h));
   float fissures=smoothstep(erosion*1.08-.15,erosion*1.08+.025,narrow);
   return mix(color,(halo+plume)*dissolve,smoothstep(1.-edge,1.+edge,r))*mix(1.,shell*fissures,shock)*smoothstep(-.035,.05,blast);
 }
 void main(){
  vec2 p=(gl_FragCoord.xy-.5*size)/min(size.x,size.y);
  float phase=time-1.61;
  p+=vec2(sin(time*68.),cos(time*46.))*.007*exp(-abs(phase-.19)*5.);
  float u=clamp(time/1.61,0.,1.);
  bool portrait=size.x<size.y;
  float ratio=max(size.x,size.y)/min(size.x,size.y);
  float radius=mix(min(.17,ratio*.117),.197,u);
  float gap=mix(min(.52,ratio*.30),radius,u*(.28+.72*u));
  vec2 xy=turn((portrait?-1.34:.15)*(1.-u*.22))*p;
  float r=length(p),dt=max(0.,phase);
  vec3 col=vec3(.003,.011,.017);
  if(phase<.102){
    col+=(planet(xy,-1.,gap,radius,phase)+planet(xy,1.,gap,radius,phase))*(1.-smoothstep(.018,.099,phase));
  }
  float burst=exp(-abs(phase-.085)*(phase<.085?11.:3.1));
  float ring=.025+dt*1.29;
  float a=atan(p.y,p.x);
  float grain=rock(vec2(a/6.283+.5,r*.68-time*.05));
  float band=abs(r-ring+dt*.17*(grain-.41));
  col+=mix(fire,ice,.5-.46*cos(a))*(.45+grain)*exp(-band/(.004+.044*dt))*smoothstep(.0,.14,dt)*(1.-smoothstep(.18,1.15,dt));
  col+=vec3(1.,.53,.18)*burst*(.37/(.025+r*4.)+.75*exp(-abs(p.y+.055*p.x)*140.-abs(p.x)*2.));
  col+=vec3(1.,.85,.54)*burst*2.*exp(-r/(.032+.34*dt));
  if(dt>0. && dt<3.94){
    float warp=p.y-.1*sin(p.x*4.1+dt*.48);
    float f=exp(-abs(warp)*9.);
    float haze=textureLod(terrain,vec2(p.x*.37-dt*.047,warp*.63+dt*.086),2.2).r;
    float wisps=.5+.5*sin(warp*276.+haze*6.+p.x*10.);
    float burn=smoothstep(.1,.84,dt)*(1.-smoothstep(.51,1.18,dt));
    col+=mix(ice,fire,.5+.42*sin(a+dt))*(haze*haze+.055)*f*(.38+wisps*.39)*burn;
    col+=vec3(1.,.37,.08)*burn*.083*exp(-r*4.);
  }
  // The idle film stores only the central two thirds. Match the page
  // background at its edges, with no seam when the collision starts.
  float trim=(1.-smoothstep(.0,.6,time))*smoothstep(.29,.332,abs(p.y));
  pixel=vec4(mix(col,vec3(1.,3.,5.)/255.,trim),1.);
 }`,
  )
  // Irregular shells, lit from the contact point. Each vertex follows its
  // fragment through the perspective divide, including the close fly-by.
  const fragments = program(
    `
  layout(location=0) in vec3 unit;
  layout(location=1) in float offset;
  out vec3 world, local, heat,normal;
  out float opacity, hot, index;
  float hash(uint n){
    n=(n^(n>>16u))*2246822519u;
    n=(n^(n>>13u))*3266489917u;
    return float(n^(n>>16u))/4294967296.;
  }
  // Value noise with the exact spatial derivative at the mesh vertex.
  vec4 rough(vec3 x){
    vec3 i=floor(x),f=fract(x),k=f*f*(3.-2.*f);
    vec4 a=vec4(0.);
    for(int j=0;j<8;j++){
      vec3 o=vec3(j&1,(j>>1)&1,j>>2);
      float v=hash(uint(dot(i+o,vec3(1.,191.,31469.))))-.5;
      vec3 w=mix(1.-k,k,o);
      a.xyz+=v*w.yzx*w.zxy*(2.*o-1.)*6.*f*(1.-f);
      a.w+=v*w.x*w.y*w.z;
    }
    return a;
  }
  mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  void main(){
   uint id=uint(gl_InstanceID)+uint(offset);
   bool hero=id==0u;
   float r=hash(id+12u),seed=hash(id+198u),z=hash(id+833u);
   bool large=id<28u;
   float side=hero?1.:id%2u==0u?-1.:1.;
   heat=side>0.?vec3(1.,.28,.045):vec3(.085,.85,.7);
   float angle=hash(id+717u)*6.28318;
   vec2 dir=vec2(cos(angle),sin(angle));
   float dt=time-1.61;
   float birth=hero?.13:-.029+.184*seed;
   float age=max(0.,dt-birth);
   float speed=.15+z*.66;
   vec2 start=vec2(.142*side,0.)+dir*seed*.142;
   vec2 vel=(dir+vec2(.38*side,0.))*speed;
   float dist=1.07-age*(r*1.28-.27);
   vec2 xy=start+vel*age;
   float radius=(large?.031+.039*z:.003+.021*pow(seed,4.));
   if(hero){
     // The lens passes just to the left of the largest piece.
     dist=1.182-age*.62;
     xy=vec2(.13-.118*age,-.024+.022*age);
     radius=.097;
   }
   float vanish=hero?2.2:1.96+.96*z;
   opacity=smoothstep(birth,birth+.115,dt)*(1.-smoothstep(vanish-(hero?.205:.68),vanish,dt));
   if(!hero && dist<.20)opacity*=smoothstep(.06,.2,dist);
   hot=exp(-age*2.6);
   index=hero?0.:.1+r;
   if(opacity<.003 || dist<-.1){gl_Position=vec4(2.,2.,2.,1.);return;}
   // Differentiate the radial surface analytically. Smooth normals are
   // independent of the projected triangle size even during the fly-by.
   vec3 u=unit;
   vec3 A=vec3(4.7,2.1,-2.4),B=vec3(-2.4,4.9,3.5),C=vec3(3.2,-4.6,6.8);
   vec3 D=vec3(10.4,8.7,-6.4),E=vec3(-15.6,7.8,10.1);
   float a=dot(u,A)+r*26., b=dot(u,B)+seed*42., c=dot(u,C)+r*43.;
   float d=dot(u,D)+seed*17., e=dot(u,E)+r*15.;
   float R=.87+.136*sin(a)+.104*cos(b)+.07*sin(c)+.042*cos(d)+.023*sin(e);
   vec3 grad=.136*cos(a)*A-.104*sin(b)*B+.07*cos(c)*C-.042*sin(d)*D+.023*cos(e)*E;
   // Narrow ridges and chipped edges break up the broad fracture planes.
   vec3 uvw=u*3.1+seed*127.;
   for(int j=0;j<3;j++){
     vec4 field=rough(uvw);
     float freq=exp2(float(j));
     float crest=sqrt(.0009+field.w*field.w);
     R+=(.24-crest)*.27/freq;
     grad-=.837*field.xyz*field.w/crest;
     uvw=uvw*2.+vec3(.32,.54,.14);
   }
   vec3 axis=normalize(vec3(.8,seed-.3,r-.63));
   float tip=dot(axis,u);
   R+=.53*pow(max(.0,tip),18.)-.11*abs(tip);
   grad+=axis*(9.54*pow(max(.0,tip),17.)-.11*sign(tip));
   // Cut across the rough shell at oblique angles. Only the very edge of
   // the fracture is rounded, so the silhouette keeps its sharp corners.
   for(int j=0;j<4;j++){
     vec3 plane=normalize(j==0?vec3(-1.,r-.5,seed):j==1?vec3(.47,-1.,-.17):j==2?vec3(-.33,.42,1.):vec3(.42,.91,-.51));
     float facing=max(.1,dot(plane,u));
     float cut=(.55+.15*seed)/facing+.014*sin(d)+.009*cos(e);
     vec3 cutGrad=-(.55+.15*seed)*plane/(facing*facing)+.014*cos(d)*D-.009*sin(e)*E;
     float w=clamp(.5+(R-cut)*18.,0.,1.);
     R=mix(R,cut,w)-.02778*w*(1.-w);
     grad=mix(grad,cutGrad,w);
   }
   local=unit*R;
   vec3 stretch=vec3(1.12,.46+seed*.32,.51+r*.48);
   vec3 chunk=local*stretch;
   normal=normalize((u-(grad-u*dot(grad,u))/R)/stretch);
   mat2 rx=spin(angle+age*(hero?1.45:2.+5.*z)),ry=spin(r*10.+age*side*(hero?2.:3.+seed*3.)),rz=spin(seed*7.-age*side);
   chunk.yz=rx*chunk.yz;normal.yz=rx*normal.yz;
   chunk.xz=ry*chunk.xz;normal.xz=ry*normal.xz;
   chunk.xy=rz*chunk.xy;normal.xy=rz*normal.xy;
   world=vec3(xy,1.-dist)+chunk*radius;
   float w=1.-world.z;
   gl_Position=vec4(world.xy*2.*min(size.x,size.y)/size, w*1.016-.043,w);
 
  }`,
    `
  in vec3 world,local,heat,normal;
  in float opacity,hot,index;
  out vec4 pixel;
  // Band-limited 3D stone. No UV projection, wrapping or bitmap zoom.
  vec4 hash4(vec4 v){
    uvec4 q=uvec4(ivec4(v));
    q=(q^(q>>16u))*2246822519u;
    q=(q^(q>>13u))*3266489917u;
    return vec4(q^(q>>16u))/4294967296.;
  }
  float grain(vec3 xyz){
    vec3 i=floor(xyz),f=fract(xyz); f=f*f*(3.-2.*f);
    vec4 q=dot(i,vec3(1.,71.,151.))+vec4(0.,1.,71.,72.);
    vec4 g=mix(hash4(q),hash4(q+151.),f.z);
    return mix(mix(g.x,g.y,f.x),mix(g.z,g.w,f.x),f.y);
  }
  void main(){
    vec3 p=local*3.3+index*18.;
    float scale=max(length(dFdx(p)),length(dFdy(p)));
    float large=grain(p);
    p+=large*.64;
    float h=0.,fine=0.,ridge=0.;
    float freq=1.;
    for(int j=0;j<11;j++){
      float strength=1.-smoothstep(.26,1.12,scale*freq);
      float l=(grain(p)-.5)*strength;
      h+=l/sqrt(freq);
      ridge+=(.4-abs(l)*2.)*strength/sqrt(freq);
      fine+=l*min(1.,freq*.08);
      p=p.yzx*2.07+vec3(4.71,1.47,3.81);
      freq*=2.07;
    }
    h=.43+.52*h;
    fine=.41+.36*fine;
    vec3 eye=normalize(vec3(0.,0.,1.)-world);
    vec3 n=normalize(normal);
    float rockHeight=.66*h+fine*.16+ridge*.29;
    vec2 detail=vec2(dFdx(rockHeight),dFdy(rockHeight));
    vec3 N=normalize(n-vec3(detail,0.)*4.);
    vec3 L=normalize(-world+vec3(0.,.04,.08));
    float edge=pow(1.-abs(dot(eye,n)),2.);
    float diff=max(0.,dot(N,L));
    float cold=max(0.,dot(N,normalize(vec3(.45,.79,.22))));
    float seams=smoothstep(.525,.76,h+.08*fine);
    float veins=abs(h+.18*fine+.041*ridge-.628);
    float molten=exp(-veins*69.)+.24*exp(-veins*19.);
    float closeLight=1.-smoothstep(.0,.045,index);
    float core=molten*smoothstep(.41,.65,large)*(.27+.76*closeLight);
    
    vec3 base=vec3(.029,.046,.054)*(.18+1.65*cold)*(h+.35);
    base+=mix(heat,vec3(1.,.68,.31),hot)*(.52+hot)*diff*(.28+h);
    base+=heat*(.17+hot)*seams*seams*2.1;
    base+=heat*edge*(.12+.52*diff)+vec3(.045,.056,.069)*pow(cold,4.);
    base+=vec3(1.,.47,.15)*hot*hot*.61;
    base+=core*mix(heat,vec3(1.,.7,.18),molten*.42);
    base+=closeLight*(.065+.42*cold)*vec3(.36,.57,.63)*(.4+h);
    base+=heat*(.042+.11*closeLight)*edge;
    base+=closeLight*heat*.24*smoothstep(.35,.62,fine);
    base+=closeLight*heat*pow(max(0.,dot(N,normalize(vec3(1.,-.55,.22)))),4.)*(.22+h);
    pixel=vec4(base,opacity);
  }`,
  )
  // Closed latitude rings. Unit normals share their displacement at seams.
  function sphere(cols, rows) {
    const verts = [],
      indices = []
    const xyz = (x, y) => {
      const a = (2 * Math.PI * x) / cols,
        b = Math.PI * (y / rows - 0.5)
      return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]
    }
    for (let y = 0; y <= rows; y++)
      for (let x = 0; x <= cols; x++) {
        verts.push(...xyz(x, y))
        if (x === cols || y === rows) continue
        const a = y * (cols + 1) + x,
          b = a + 1,
          c = b + cols + 1,
          d = c - 1
        indices.push(a, b, c, a, c, d)
      }
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(indices),
      gl.STATIC_DRAW,
    )
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
    return (count) => {
      gl.bindVertexArray(vao)
      gl.drawElementsInstanced(
        gl.TRIANGLES,
        indices.length,
        gl.UNSIGNED_SHORT,
        0,
        count,
      )
      gl.bindVertexArray(null)
    }
  }
  const stones = sphere(32, 20),
    boulders = sphere(120, 80),
    closeup = sphere(320, 192)
  const dust = program(
    `
 out vec3 color;
 uniform vec3 sky;
 float rnd(float n){return fract(52.982*fract(n*.06711056+n*.00583715));}
 void main(){
  uint seed=uint(gl_VertexID)*747796405u+2891336453u;
  seed=((seed>>((seed>>28u)+4u))^seed)*277803737u;
  seed=(seed>>22u)^seed;
  float key=float(seed&65535u), a=6.283185*float(seed>>16u)/65536.;
  float rate=rnd(key), depth=rnd(key+float(gl_VertexID)*.1273), bright=rnd(key*.731);
  float dt=max(0.,time-1.61-depth*.12);
  float radial=(1.-exp(-dt*(1.18+rate)))*(.07+rate*1.31);
  a+=.13*sin(a*9.+dt)*rate;
  vec2 p=vec2(cos(a),sin(a))*radial;
  if(gl_VertexID%3!=0){
    p.y*=.26+depth*.33;
    p.y+=.055*sin(p.x*3.8+dt*.47)*smoothstep(.15,1.25,dt);
  }
  p*=1.+.2*dt;
  // Match render-motion.mjs in the original 1440x810 coordinate system.
  // The lower current uses a half turn, the mobile film a quarter turn.
  bool portrait=size.y>size.x;
  vec2 src=portrait?vec2(-p.y,p.x):p;
  float side=step(0.,src.x*.32-src.y);
  float signX=1.-2.*side;
  float off=sky.z*.5235987756+side*1.9;
  float go=smoothstep(.88+rate*.51,2.8+depth*.46,dt);
  float f=pow(depth,1.6);
  float x0=.5+src.x*signX*min(size.x,size.y)/sky.x;
  float x=x0+smoothstep(.68,2.7,dt)*(.18*(depth-.5)+.067*(dt-1.77));
  float y=80.+(1.+.06*side)*(
    365.*exp(-max(-.08,x)*1440./230.)-68.*x+
    74.*sin(x*8.+off+1.8*f)+16.*cos(x*17.-off+f*4.)+
    (f-.5)*(160.+118.*cos(x*9.+2.*off))+24.*sin(x*11.+off*2.+f*1.8));
  vec2 target=signX*(vec2(x-.5,.5-y/810.)*sky.xy)/min(size.x,size.y);
  src=mix(src,target,go);
  p=portrait?vec2(src.y,-src.x):src;
  float light=smoothstep(.0,.08,dt)*(1.-smoothstep(2.,4.14,dt));
  vec3 tint=mix(vec3(.23,.97,.86),vec3(1.,.43,.11),smoothstep(-.5,.5,cos(a)+.34-depth));
  vec3 filmColor=f>.88?vec3(1.,.53,.23):mix(vec3(.12,.85,.73),vec3(.19,.52,.90),side);
  tint=mix(tint,filmColor,go);
  color=mix(tint,vec3(1.,.96,.79),bright*.52)*light*(.12+pow(bright,7.)*1.55)*(1.-.47*go);
  gl_Position=vec4(p*min(size.x,size.y)*2./size,0.,1.);
  gl_PointSize=max(1.,min(size.x,size.y)/850.*(1.35+pow(depth,10.)*5.));
 }`,
    `
 in vec3 color; out vec4 pixel;
 void main(){vec2 p=gl_PointCoord-.5;pixel=vec4(color*exp(-dot(p,p)*18.),1.);}
 `,
  )
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  )
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surface)
  gl.blendFunc(gl.ONE, gl.ONE)
  gl.generateMipmap(gl.TEXTURE_2D)
  return (t, wind = t) => {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.BLEND)
    globes(t, wind)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (t > 1.61) {
      gl.enable(gl.BLEND)
      dust(t)
      gl.drawArrays(gl.POINTS, 0, 57000)
    }
    if (t > 1.61 && t < 4.56) {
      gl.enable(gl.DEPTH_TEST)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      fragments(t)
      gl.vertexAttrib1f(1, 1)
      boulders(27)
      gl.vertexAttrib1f(1, 28)
      stones(383)
      if (t > 1.74 && t < 3.91) {
        gl.vertexAttrib1f(1, 0)
        closeup(1)
      }
      gl.disable(gl.DEPTH_TEST)
      gl.blendFunc(gl.ONE, gl.ONE)
    }
  }
}
