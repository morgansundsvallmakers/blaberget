// Export the same Esri imagery already loaded for the Blåberget terrain,
// rectified onto a flat SWEREF99 TM image (north up, no 3D objects).
import * as THREE from 'three';

export async function exportImageryPng({terrain,imageryTexture,imageryUV}) {
  if(!terrain || !imageryTexture || !imageryUV) throw new Error('Ladda flygfotot först.');
  const width=2000, height=1600;
  let exportRenderer,geometry,material;
  try {
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(0xffffff);
    geometry=terrain.geometry.clone();
    const positions=geometry.getAttribute('position');
    for(let i=0;i<positions.count;i++)positions.setY(i,0);
    positions.needsUpdate=true;
    geometry.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(imageryUV),2));
    material=new THREE.MeshBasicMaterial({map:imageryTexture,side:THREE.DoubleSide});
    const mesh=new THREE.Mesh(geometry,material);
    scene.add(mesh);
    // Terrain coordinates: X east, -Z north, Y altitude.
    const camera=new THREE.OrthographicCamera(-500,500,400,-400,0.1,1000);
    camera.position.set(0,100,0);
    camera.up.set(0,0,-1);
    camera.lookAt(0,0,0);
    camera.updateProjectionMatrix();
    exportRenderer=new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});
    exportRenderer.setPixelRatio(1);
    exportRenderer.setSize(width,height,false);
    exportRenderer.outputColorSpace=THREE.SRGBColorSpace;
    exportRenderer.toneMapping=THREE.NoToneMapping;
    exportRenderer.render(scene,camera);

    const image=document.createElement('canvas');
    image.width=width;image.height=height;
    const ctx=image.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('Kunde inte skapa PNG-bilden.');
    ctx.drawImage(exportRenderer.domElement,0,0,width,height);

    // Keep source credits inside the exported image.
    const credit='Flygbild: Esri, Maxar, Earthstar Geographics och GIS User Community';
    ctx.fillStyle='rgba(12,21,17,.8)';
    ctx.fillRect(0,height-39,width,39);
    ctx.font='23px sans-serif';ctx.fillStyle='#ffffff';
    ctx.fillText(credit,16,height-12);

    const blob=await new Promise((resolve,reject)=>{
      image.toBlob(result=>result?resolve(result):reject(new Error('PNG-exporten misslyckades.')),'image/png');
    });
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download='blaberget-flygfoto-sweref99tm-2000x1600.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    return {width,height};
  } finally {
    geometry?.dispose();
    material?.dispose();
    exportRenderer?.dispose();
    exportRenderer?.forceContextLoss();
    exportRenderer?.domElement.remove();
  }
}
