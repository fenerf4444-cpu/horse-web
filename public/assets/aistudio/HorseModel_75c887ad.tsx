import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import horseAsset from '@/assets/models/thoroughbred.glb.asset.json';
import jockeyAsset from '@/assets/models/jockey.glb.asset.json';
import { scenePalette as p } from '../palette';
import type { Horse } from '../sim/data';

export function HorseModel({coat='doru',running=false,speed=57,number=1,rider=true,onReady}:{coat?:Horse['coat'];running?:boolean;speed?:number;number?:number;rider?:boolean;onReady?:()=>void}) {
  const {scene}=useGLTF(horseAsset.url);
  const root=useRef<THREE.Group>(null);
  const uniforms=useMemo(()=>({phase:{value:number*.8},running:{value:0}}),[number]);
  const model=useMemo(()=>{
    const object=scene.clone(true);
    object.traverse(node=>{
      if(node instanceof THREE.Mesh){
        node.castShadow=true;node.receiveShadow=true;
        const original=Array.isArray(node.material)?node.material[0]:node.material;
        if(!(original instanceof THREE.MeshStandardMaterial))return;
        const material=original.clone();
        material.roughness=.63;
        material.color.set(coat==='yağız'?p.ink:coat==='kır'?p.white:coat==='al'?p.sun:p.white);
        if(coat==='kır'){material.map=null;material.roughness=.8;}
        if(coat==='yağız')material.roughness=.5;
        material.onBeforeCompile=shader=>{
          shader.uniforms['horsePhase']=uniforms.phase;shader.uniforms['isRunning']=uniforms.running;
          shader.vertexShader='uniform float horsePhase; uniform float isRunning;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          float legWeight = (1.0 - smoothstep(0.83, 1.18, position.y)) * isRunning;
          float phaseOffset = (position.z > -0.15 ? 0.0 : 2.0) + (position.x > 0.0 ? 0.65 : 0.0);
          float angle = sin(horsePhase + phaseOffset) * 0.65 * legWeight;
          float pivotY = 1.08;
          float pivotZ = position.z > -0.15 ? 0.31 : -0.73;
          float dy = transformed.y-pivotY;
          float dz = transformed.z-pivotZ;
          transformed.y = max(0.02, pivotY + cos(angle)*dy - sin(angle)*dz);
          transformed.z = pivotZ + sin(angle)*dy + cos(angle)*dz;
          transformed.y += sin(horsePhase*2.0)*0.018*isRunning;
          `);
        };
        material.customProgramCacheKey=()=>`horse-${coat}`;
        node.material=material;
      }
    });
    return object;
  },[scene,coat,uniforms]);
  useEffect(()=>{onReady?.();return ()=>{model.traverse(n=>{if(n instanceof THREE.Mesh){const materials=Array.isArray(n.material)?n.material:[n.material];materials.forEach(m=>m.dispose());}});};},[model,onReady]);
  useFrame((_,dt)=>{
    uniforms.running.value=running?1:0;
    uniforms.phase.value+=Math.min(dt,.05)*(running?speed/57*12:1);
    if(root.current){root.current.position.y=running?.065+Math.sin(uniforms.phase.value*2)*.035:Math.sin(uniforms.phase.value)*.005;}
  });
  return <group ref={root}>
    <primitive object={model}/>
    <mesh position={[0,1.2,.08]} castShadow><boxGeometry args={[.6,.04,.62]}/><meshStandardMaterial color={p.cloth} roughness={.9}/></mesh>
    {rider && <Jockey/>}
  </group>;
}

function Jockey(){
  const {scene}=useGLTF(jockeyAsset.url);
  const model=useMemo(()=>{
    const obj=clone(scene);
    obj.traverse(n=>{
      if(n instanceof THREE.Mesh){
        n.castShadow=true;
        const material=new THREE.MeshStandardMaterial({color:p.white,roughness:.9});
        material.onBeforeCompile=shader=>{
          shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float bodyHeight;');
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbodyHeight=position.y;');
          shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float bodyHeight;');
          const skin=new THREE.Color(p.sun),shirt=new THREE.Color(p.cloth),boot=new THREE.Color(p.ink);
          shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>\nif(bodyHeight>150.0) diffuseColor.rgb=vec3(${skin.r},${skin.g},${skin.b}); else if(bodyHeight>96.0) diffuseColor.rgb=vec3(${shirt.r},${shirt.g},${shirt.b}); else if(bodyHeight<40.0) diffuseColor.rgb=vec3(${boot.r},${boot.g},${boot.b});`);
        };
        n.material=material;
      }
      if(n instanceof THREE.Bone){
        if(n.name==='Spine')n.rotateX(.7);
        if(n.name==='Head')n.rotateX(-.5);
        if(n.name==='LeftUpLeg'){n.rotateX(-1.15);n.rotateZ(.22);}
        if(n.name==='RightUpLeg'){n.rotateX(-1.15);n.rotateZ(-.22);}
        if(n.name==='LeftLeg'||n.name==='RightLeg')n.rotateX(1.6);
        if(n.name==='LeftArm'||n.name==='RightArm')n.rotateX(-.6);
        if(n.name==='LeftForeArm'||n.name==='RightForeArm')n.rotateX(-.7);
        if(n.name==='Head'){
          const helmet=new THREE.Mesh(new THREE.SphereGeometry(12.0,16,10,0,Math.PI*2,0,Math.PI*.6),new THREE.MeshStandardMaterial({color:p.cloth,roughness:.5}));
          helmet.position.y=17;n.add(helmet);
        }
      }
    });
    obj.updateMatrixWorld(true);
    return obj;
  },[scene]);
  return <group position={[0,.62,.02]} scale={.0075}><primitive object={model}/></group>;
}
useGLTF.preload(horseAsset.url);
useGLTF.preload(jockeyAsset.url);
