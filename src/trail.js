import {DataArrayTexture,RedFormat,RepeatWrapping,LinearFilter,Vector2} from 'three'

// The ski simulation always advances downhill. Once the edge and the widest
// possible bank have passed a row, it will not change again. Keep these
// rows for the whole replay, including the approach to the very first frame.
// 128 x 5 m covers eight seconds at 43 m/s plus 230 m of older turns.
const layers=128,metres=5,width=256,guard=8
const {min,max,abs,floor,round}=Math

export function trailArchive(field,size,ppm){
  // Reduce the original signed heights in 2x2 boxes. Wrap X within each
  // row, keeping an unwrapped centre in the first scanline of each layer.
  // A steep traverse can cross many X seams without repeating the print.
  const scale=ppm/2,rows=metres*scale,height=1+2*guard+rows
  const stride=height*width,mask=size-1
  const data=new Uint8Array(layers*stride)
  const atlas=new DataArrayTexture(data,width,height,layers)
  atlas.format=RedFormat
  atlas.wrapS=RepeatWrapping
  atlas.magFilter=atlas.minFilter=LinearFilter
  const limits=new Vector2()
  let next=null
  function reset(){
    // A distance bound excludes the previous run and any not-yet-written
    // rows. Leave the storage allocated and reuse it across resets.
    next=null
    limits.set(0,0)
  }
  function copy(x,y){
    const layer=floor(y/rows),row=y-layer*rows
    const tile=(layer&(layers-1))*stride,head=tile+width*(1+guard+row)
    const a=((2*y)&mask)*size,b=a+size
    const p=field.pixels
    data.fill(128,head,head+width)
    let left=Infinity,right=-Infinity
    for(let i=x-size/4;i<x+size/4;i++){
      const j=(i*2)&mask
      const sum=p[a+j]+p[a+j+1]+p[b+j]+p[b+j+1]
      if(sum===512)continue
      data[head+(i&(width-1))]=(sum+2)>>2
      left=min(left,i);right=max(right,i)
    }
    // One byte identifies the middle of the occupied interval to within
    // one metre. Zero marks empty air, including gaps after take-off.
    data[tile+row]=left>right?0:128+round((left+right+1)/(4*scale))
    atlas.addLayerUpdate(layer&(layers-1))
    // Overlap adjacent layers by enough for bilinear filtering and the
    // shading footprint. No branches or coordinate resets inside a stencil.
    if(row<guard||row>=rows-guard){
      const offset=row<guard?-1:1
      const neighbour=(layer+offset)&(layers-1)
      const other=neighbour*stride+width*(1+guard+row-offset*rows)
      data.copyWithin(other,head,head+width)
      atlas.addLayerUpdate(neighbour)
    }
  }
  function advance(p){
    // Allow for the full skidding width, stance and displaced lip before
    // sealing a row. Finish only after both skis have written this step.
    const end=floor((p.s-1.55)*scale)
    if(next===null||abs(next-end)>size/4){
      next=end
      limits.set(end/scale,end/scale)
    }
    if(next>=end)return
    const x=round(field.center.x*scale)
    while(next<end)copy(x,next++)
    limits.y=next/scale
    atlas.needsUpdate=true
  }
  const uniforms={archive:{value:atlas},archiveBounds:{value:limits},rider:{value:field.rider}}
  const glsl=`
    uniform highp sampler2DArray archive;
    uniform vec2 archiveBounds;
    float trailLevel(highp sampler2DArray archive,vec3 uv,vec2 shift){
      vec2 scale=vec2(${scale}.)/vec2(${width}.,${height}.);
      return 2.*(texture(archive,uv+vec3(shift*scale,0.)).r-128./255.);
    }
    // A narrow hollow sees less of the sky than a flat scraped bed.
    // Reuse the four slope samples so smooth banks keep their brightness.
    float cutOcclusion(vec2 positive,vec2 negative,float level){
      vec2 curvature=positive+negative-2.*level;
      float hollow=max(0.,curvature.x+curvature.y);
      return .202*smoothstep(.018,.174,hollow)*(1.-smoothstep(.17,.36,-level));
    }
    void oldTrack(highp sampler2DArray archive,vec2 archiveBounds,
                  vec2 q,vec3 L,vec3 skiN,float age,float blend,
                  vec2 dx,vec2 dy,inout vec3 N,
                  inout float depth,inout float rim,inout float shade,inout float hollow){
      float reach=(1.-smoothstep(158.,230.,age))*blend;
      // The stencil reaches 34 cm forward. Even an older replay frame
      // can only read rows already complete at its own shutter time.
      if(age<2.||reach<=0.||q.y<archiveBounds.x+.4||q.y>=archiveBounds.y-.4)return;
      // One metre of downhill progress can span nearly four metres across
      // the hill. Consult the local centre of each row before sampling it.
      float layer=floor(q.y/${metres}.);
      float row=(q.y-layer*${metres}.)*${scale}.;
      layer=mod(layer,${layers}.);
      float code=texelFetch(archive,ivec3(int(row),0,int(layer)),0).r*255.;
      if(code<.5||abs(q.x-2.*(code-128.))>5.98)return;
      vec3 uv=vec3(q.x*${scale}./${width}.,(row+${guard+1}.)/${height}.,layer);
      // Integrate four subpixel positions on a rotated grid. Keep the
      // bed and the bank separate so that a bright raised edge cannot
      // cancel a cut less than a pixel wide.
      float span=max(length(dx),length(dy));
      float blur=smoothstep(.025,.145,span);
      float scale=min(1.29,.68/max(.001,span));
      vec2 u=(.125*dx+.375*dy)*scale;
      vec2 v=(.125*dy-.375*dx)*scale;
      float h=trailLevel(archive,uv,vec2(0.));
      vec4 tap=vec4(trailLevel(archive,uv,-u),trailLevel(archive,uv,u),trailLevel(archive,uv,-v),trailLevel(archive,uv,v));
      float floorHeight=dot(min(tap,vec4(0.)),vec4(.21))+.16*min(h,0.);
      float bank=dot(max(tap,vec4(0.)),vec4(.21))+.16*max(h,0.);
      if(span>.072){
        // At the far end of a turn, where even two ski cuts can fit
        // within one pixel, widen the footprint before they merge.
        float limit=min(1.,.36/max(.001,span));
        vec2 a=(.633*dx+.245*dy)*limit;
        vec2 b=(.633*dy-.245*dx)*limit;
        vec2 c=(.483*dx-.469*dy)*limit;
        vec2 e=(.483*dy+.469*dx)*limit;
        vec4 p=vec4(trailLevel(archive,uv,-a),trailLevel(archive,uv,a),trailLevel(archive,uv,-b),trailLevel(archive,uv,b));
        vec4 r=vec4(trailLevel(archive,uv,-c),trailLevel(archive,uv,c),trailLevel(archive,uv,-e),trailLevel(archive,uv,e));
        float weight=.49*smoothstep(.072,.157,span);
        floorHeight=mix(floorHeight,dot(min(p,vec4(0.))+min(r,vec4(0.)),vec4(.125)),weight);
        bank=mix(bank,dot(max(p,vec4(0.))+max(r,vec4(0.)),vec4(.125)),weight);
      }
      if(bank-floorHeight<.002)return;
      vec2 d=vec2(.054+.041*blur,0.);
      vec2 positive=vec2(trailLevel(archive,uv,d),trailLevel(archive,uv,d.yx));
      vec2 negative=vec2(trailLevel(archive,uv,-d),trailLevel(archive,uv,-d.yx));
      vec2 grad=positive-negative;
      float wall=trailLevel(archive,uv,vec2(L.x,-L.z)*.11)-h;
      float rise=.64*max(0.,dot(skiN,L))/max(.34,skiN.y);
      float relief=reach*(1.-.991*blur);
      N=normalize(N+vec3(-grad.x,0.,grad.y)*(relief*1.78/(1.+1.81*length(grad))));
      hollow+=.73*relief*cutOcclusion(positive,negative,h);
      depth-=reach*floorHeight;
      rim+=reach*bank;
      shade+=relief*smoothstep(.055,.43,wall-rise);
    }
  `
  return {uniforms,glsl,advance,reset,dispose:()=>atlas.dispose()}
}
