const weather=['晴空','晚霞','飘雪','极光']
const number=n=>String(n).padStart(2,'0')

export function albumEntries(world,state){
  if(!state.album)return []
  const sites=[...world.places,...(state.habitats??[])]
  return sites.map((site,index)=>{
    const animal=site.entry!=null
    const record=state.album[site.id]
    const shot=record&&/^data:image\/jpeg;base64,/i.test(record.image)?record:null
    const seen=(animal?state.sightings:state.found).has(site.id)
    return {...site,album:true,animal,seen,shot,visited:!!shot,number:number(index+1)}
  })
}

// A field guide illustration fills only empty slots. Saved photos always
// use the original aspect ratio with their caption outside the image.
export const albumPage=`
  <div class="atlas-album" hidden>
    <figure>
      <div class="album-view">
        <img id="albumPhoto" alt="" draggable="false" hidden>
        <div class="album-negative">
          <svg viewBox="0 0 640 360" aria-hidden="true">
            <circle cx="494" cy="110" r="53" fill="#ffe5a5"/>
            <path fill="#fff" opacity=".24" d="M0 154 103 60 163 108 212 80 319 179 414 111 441 144 524 91 589 138 640 103V360H0Z"/>
            <path fill="#fff" opacity=".69" d="M66 94 103 60 135 86 117 81 106 93 96 78 88 92ZM486 116 524 91 567 123 537 111 517 121 510 103Z"/>
            <path fill="#fff" opacity=".18" d="M103 60 163 108 212 80 146 179 139 123ZM524 91 589 138 576 194 532 153Z"/>
            <path fill="currentColor" opacity=".35" d="M0 104 69 128 155 209 229 169 309 221 448 181 584 111 640 143V360H0Z"/>
            <path fill="currentColor" opacity=".64" d="M0 156 78 180 102 201 219 239 267 233 357 252 507 182 585 174 640 135V360H0Z"/>
            <path fill="currentColor" d="M0 198Q114 219 204 263T448 257L640 202V360H0Z"/>
            <g fill="currentColor">
              <path id="albumFir" d="M0-66-9-42-5-43-14-27-9-28-18-8-2-9-2 2H2V-9L18-8 9-28 14-27 5-43 9-42Z"/>
              <use href="#albumFir" transform="translate(34 220) scale(.73)"/>
              <use href="#albumFir" transform="translate(74 239) scale(1.3)"/>
              <use href="#albumFir" transform="translate(101 243) scale(.82)"/>
              <use href="#albumFir" transform="translate(129 255) scale(.53)"/>
              <use href="#albumFir" transform="translate(502 252) scale(.57)"/>
              <use href="#albumFir" transform="translate(526 249) scale(.78)"/>
              <use href="#albumFir" transform="translate(568 241) scale(1.56)"/>
              <use href="#albumFir" transform="translate(602 234) scale(1.06)"/>
            </g>
            <path fill="none" stroke="#fff" stroke-width="2.4" d="M32 76V32H76M564 32H608V76M32 284V328H76M564 328H608V284"/>
            <path fill="none" stroke="#fff" stroke-dasharray="2 7" d="M32 180H194M446 180H608M320 32V58"/>
          </svg>
          <i></i><b>待拍摄</b>
        </div>
      </div>
      <figcaption>
        <em></em><strong id="albumLabel"></strong>
        <span id="albumMeta"></span><span id="albumStars" role="img"></span>
      </figcaption>
    </figure>
  </div>`

function stars(score){
  const star=lit=>`<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="${lit?'currentColor':'#b8c4c7'}" d="M10 1l2.9 5.6L19 8l-4.5 4.4.9 6.4-5.4-3-5.4 3 .9-6.4L1 8l6.1-1.4Z"/></svg>`
  return [1,2,3].map(n=>star(score>=n)).join('')
}

export function thumbnail(button,item,icon){
  const {name,shot,kind}=item
  button.setAttribute('aria-label',name+', '+(shot?shot.score+' 星':'待拍摄'))
  button.innerHTML='<i></i><span></span><small></small>'
  const image=button.querySelector('i')
  if(shot){
    const img=new Image()
    img.alt='';img.draggable=false;img.src=shot.image
    image.append(img)
  }else image.innerHTML=icon(kind)
  button.querySelector('span').textContent=name
  button.querySelector('small').textContent=shot?weather[shot.weather]+' / '+shot.score+' 星':'待拍摄'
}

export function displayPage(panel,item,icon){
  const {name,shot,animal,seen,kind}=item
  const find=selector=>panel.querySelector(selector)
  const img=find('#albumPhoto'),rating=find('#albumStars')
  const empty=find('.album-negative')
  panel.classList.toggle('animal',animal)
  panel.classList.toggle('empty',!shot)
  img.hidden=rating.hidden=!shot
  empty.hidden=!!shot
  find('#albumLabel').textContent=name
  find('em').textContent=item.number
  if(shot){
    img.alt=name;img.src=shot.image
    find('#albumMeta').textContent=weather[shot.weather]+' / '+shot.altitude+' m'
    rating.setAttribute('aria-label',shot.score+' 星')
    rating.dataset.score=shot.score
    rating.innerHTML=stars(shot.score)
  }else{
    img.removeAttribute('src');img.alt=''
    rating.replaceChildren();delete rating.dataset.score
    rating.removeAttribute('aria-label')
    empty.querySelector('i').innerHTML=icon(kind)
    find('#albumMeta').textContent=seen?'已到访':'未到访'
  }
}

export function photoHint(animal){
  return `<span class="keyboard-tips">滑近后按 V 回看拍照. ${animal?'按 7 切至寻踪镜头. ':''}转动镜头让目标入画, 按空格保存.</span>
    <span class="pad-tips">滑近后按 RB 回看拍照. ${animal?'按 View 切至寻踪镜头. ':''}用左摇杆让目标入画, 按 A 保存.</span>
    <span class="album-touch">滑近后点相机回看拍照. ${animal?'选择寻踪镜头. ':''}拖动镜头让目标入画, 点快门保存.</span>`
}
