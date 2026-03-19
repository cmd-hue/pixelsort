/* Pixel Sorter
 - Load image via file input or drop
 - Sort pixels by brightness, hue or saturation
 - Modes: global (all pixels), per row, per column
 - Block size groups pixels into blocks when sorting
*/

const fileInput = document.getElementById('file');
const drop = document.getElementById('drop');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const metricSel = document.getElementById('metric');
const modeSel = document.getElementById('mode');
const applyBtn = document.getElementById('applyBtn');
const resetBtn = document.getElementById('reset');
const downloadBtn = document.getElementById('download');
const shuffleBtn = document.getElementById('shuffle');
const blockRange = document.getElementById('blockSize');
const blockVal = document.getElementById('blockVal');

let originalImage = null;
let imageData = null;

blockRange.addEventListener('input', ()=> blockVal.textContent = blockRange.value);

fileInput.addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) loadFile(f);
});

['dragenter','dragover'].forEach(ev=>{
  drop.addEventListener(ev, e=>{
    e.preventDefault();
    drop.classList.add('over');
  });
});
['dragleave','drop'].forEach(ev=>{
  drop.addEventListener(ev, e=>{
    e.preventDefault();
    drop.classList.remove('over');
  });
});
drop.addEventListener('drop', e=>{
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadFile(f);
});

function loadFile(file){
  const img = new Image();
  img.onload = ()=>{
    const maxW = Math.min(img.width, 1600);
    const maxH = Math.min(img.height, 1200);
    const scale = Math.min(1, maxW / img.width, maxH / img.height);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    originalImage = ctx.getImageData(0,0,canvas.width,canvas.height);
    imageData = new ImageData(new Uint8ClampedArray(originalImage.data), originalImage.width, originalImage.height);
  };
  const reader = new FileReader();
  reader.onload = ()=> img.src = reader.result;
  reader.readAsDataURL(file);
}

function reset(){
  if(!originalImage) return;
  ctx.putImageData(originalImage,0,0);
  imageData = new ImageData(new Uint8ClampedArray(originalImage.data), originalImage.width, originalImage.height);
}

function download(){
  const link = document.createElement('a');
  link.download = 'pixel-sorted.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// Utility: convert RGB to HSV and brightness (value)
function rgbToHsv(r,g,b){
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  const d = max - min;
  let h = 0, s = max === 0 ? 0 : d / max, v = max;
  if (d !== 0){
    switch(max){
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h*360, s: s*100, v: v*100 };
}

function getMetricValue(r,g,b, metric){
  if(metric === 'brightness') return rgbToHsv(r,g,b).v;
  if(metric === 'hue') return rgbToHsv(r,g,b).h;
  if(metric === 'saturation') return rgbToHsv(r,g,b).s;
  return 0;
}

function applySort(){
  if(!imageData) return;
  const w = imageData.width, h = imageData.height;
  const src = new Uint8ClampedArray(imageData.data); // copy
  const out = new Uint8ClampedArray(src.length);
  const metric = metricSel.value;
  const mode = modeSel.value;
  const blockSize = Math.max(1, parseInt(blockRange.value,10));

  if(mode === 'global'){
    // Collect pixels sequentially into blocks of blockSize (each block is an array of pixels)
    const blocks = [];
    for(let i=0;i<src.length;i+=4*blockSize){
      const block = [];
      for(let k=0;k<blockSize && (i + k*4) < src.length; k++){
        const idx = i + k*4;
        block.push({
          r: src[idx], g: src[idx+1], b: src[idx+2], a: src[idx+3],
          val: getMetricValue(src[idx], src[idx+1], src[idx+2], metric)
        });
      }
      // compute block average value
      const avg = block.reduce((s,p)=> s + p.val, 0) / block.length;
      blocks.push({pixels: block, avg});
    }
    // sort blocks by average metric
    blocks.sort((A,B)=> A.avg - B.avg);
    // flatten sorted blocks into out
    let ptr = 0;
    for(const blk of blocks){
      for(const p of blk.pixels){
        const o = ptr * 4;
        out[o]=p.r; out[o+1]=p.g; out[o+2]=p.b; out[o+3]=p.a;
        ptr++;
      }
    }
  } else if(mode === 'rows'){
    for(let y=0;y<h;y++){
      // collect row pixels into blocks
      const rowBlocks = [];
      for(let x=0;x<w;x+=blockSize){
        const block = [];
        for(let k=0;k<blockSize && (x+k)<w;k++){
          const i = (y*w + (x+k)) * 4;
          block.push({
            r: src[i], g: src[i+1], b: src[i+2], a: src[i+3],
            val: getMetricValue(src[i], src[i+1], src[i+2], metric)
          });
        }
        const avg = block.reduce((s,p)=> s + p.val, 0) / block.length;
        rowBlocks.push({pixels:block, avg});
      }
      // sort blocks across the row by avg
      rowBlocks.sort((A,B)=> A.avg - B.avg);
      // write sorted blocks back into row
      let bx = 0;
      for(const blk of rowBlocks){
        for(const p of blk.pixels){
          const o = (y*w + bx) * 4;
          out[o]=p.r; out[o+1]=p.g; out[o+2]=p.b; out[o+3]=p.a;
          bx++;
        }
      }
    }
  } else if(mode === 'columns'){
    for(let x=0;x<w;x++){
      // collect column pixels into blocks along the column
      const colBlocks = [];
      for(let y=0;y<h;y+=blockSize){
        const block = [];
        for(let k=0;k<blockSize && (y+k)<h;k++){
          const i = ((y+k)*w + x) * 4;
          block.push({
            r: src[i], g: src[i+1], b: src[i+2], a: src[i+3],
            val: getMetricValue(src[i], src[i+1], src[i+2], metric)
          });
        }
        const avg = block.reduce((s,p)=> s + p.val, 0) / block.length;
        colBlocks.push({pixels:block, avg});
      }
      // sort blocks down the column by avg
      colBlocks.sort((A,B)=> A.avg - B.avg);
      // write sorted blocks back into column
      let by = 0;
      for(const blk of colBlocks){
        for(const p of blk.pixels){
          const o = (by*w + x) * 4;
          out[o]=p.r; out[o+1]=p.g; out[o+2]=p.b; out[o+3]=p.a;
          by++;
        }
      }
    }
  }

  const result = new ImageData(out, w, h);
  ctx.putImageData(result, 0, 0);
  imageData = result;
}

function shufflePixels(){
  if(!imageData) return;
  const data = new Uint8ClampedArray(imageData.data);
  // Fisher-Yates shuffle on pixel blocks (4 bytes)
  const N = data.length / 4;
  for(let i=N-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    for(let k=0;k<4;k++){
      const ti = i*4 + k;
      const tj = j*4 + k;
      const tmp = data[ti]; data[ti]=data[tj]; data[tj]=tmp;
    }
  }
  const shuffled = new ImageData(data, imageData.width, imageData.height);
  ctx.putImageData(shuffled, 0, 0);
  imageData = shuffled;
}

// Attach events
applyBtn.addEventListener('click', applySort);
resetBtn.addEventListener('click', reset);
downloadBtn.addEventListener('click', download);
shuffleBtn.addEventListener('click', shufflePixels);

// Start with a subtle empty canvas
ctx.fillStyle = "#ddd";
ctx.fillRect(0,0,canvas.width,canvas.height);