import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, extend } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Environment, Sparkles, Float, Stars, shaderMaterial } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';

// --- Configuration & Constants ---
const GOLD_COLOR = new THREE.Color('#FFD700');
const EMERALD_COLOR = new THREE.Color('#004225');
const RED_COLOR = new THREE.Color('#800020');

// --- Shaders ---

const FoliageMaterial = shaderMaterial(
  {
    uTime: 0,
    uProgress: 0,
    uColorBase: new THREE.Color('#003311'), // Deep green
    uColorTip: new THREE.Color('#006622'), // Lighter green
    uColorGold: new THREE.Color('#FFD700'),
  },
  // Vertex Shader
  `
    uniform float uTime;
    uniform float uProgress;
    
    attribute vec3 aTargetPos;
    attribute vec3 aChaosPos;
    attribute float aRandom;
    attribute float aSize;

    varying vec2 vUv;
    varying float vRandom;
    varying float vProgress;

    void main() {
      vUv = uv;
      vRandom = aRandom;

      // Organic transition: Use aRandom to offset the start time of the transition per particle
      // smoothstep(edge0, edge1, x)
      float trigger = smoothstep(0.0, 1.0, (uProgress * 1.5) - (1.0 - aRandom) * 0.5);
      vProgress = trigger;

      vec3 pos = mix(aChaosPos, aTargetPos, trigger);

      // Wind sway effect when tree is formed
      float swayIntensity = smoothstep(0.8, 1.0, uProgress);
      if (swayIntensity > 0.0) {
         float heightFactor = clamp(pos.y / 15.0, 0.0, 1.0);
         pos.x += sin(uTime * 2.0 + pos.y) * 0.1 * heightFactor * swayIntensity;
         pos.z += cos(uTime * 1.5 + pos.x) * 0.1 * heightFactor * swayIntensity;
      }

      vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
      
      // Size attenuation
      gl_PointSize = aSize * (150.0 / -mvPosition.z) * (0.5 + 0.5 * trigger); // Smaller when chaos
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  // Fragment Shader
  `
    uniform vec3 uColorBase;
    uniform vec3 uColorTip;
    uniform vec3 uColorGold;
    
    varying float vRandom;
    varying float vProgress;

    void main() {
      // Circular particle
      vec2 coord = gl_PointCoord - vec2(0.5);
      float dist = length(coord);
      if (dist > 0.5) discard;

      // Gradient from center
      float strength = 1.0 - (dist * 2.0);
      strength = pow(strength, 2.0);

      // Color mixing
      vec3 treeColor = mix(uColorBase, uColorTip, vRandom);
      
      // Add gold sparkles randomly
      float isGold = step(0.95, vRandom);
      vec3 finalColor = mix(treeColor, uColorGold, isGold * vProgress); // Only sparkle when formed

      // Fake Specular highlight
      finalColor += vec3(1.0) * strength * 0.2;

      gl_FragColor = vec4(finalColor, 1.0);
    }
  `
);

extend({ FoliageMaterial });

// --- Components ---

function Foliage({ count = 15000, mode }) {
  const materialRef = useRef<any>(null);
  const pointsRef = useRef<THREE.Points>(null);
  
  // Progress state for Lerping
  const progressRef = useRef(0);
  const targetProgress = mode === 'FORMED' ? 1 : 0;

  const { particles, attributes } = useMemo(() => {
    const chaosPositions = new Float32Array(count * 3);
    const targetPositions = new Float32Array(count * 3);
    const randoms = new Float32Array(count);
    const sizes = new Float32Array(count);

    const height = 18;
    const baseRadius = 7;

    for (let i = 0; i < count; i++) {
      // Chaos: Random Sphere
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos((Math.random() * 2) - 1);
      const r = 15 + Math.random() * 15; // Large explosion radius
      
      chaosPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      chaosPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta); // y
      chaosPositions[i * 3 + 2] = r * Math.cos(phi);

      // Target: Cone Spiral
      const y = Math.random() * height;
      const radiusAtY = baseRadius * (1 - y / height);
      const angle = i * 2.4; // Golden angle approx for spiral
      const dist = Math.sqrt(Math.random()) * radiusAtY; // Uniform disk distribution at height Y
      
      targetPositions[i * 3] = dist * Math.cos(angle);
      targetPositions[i * 3 + 1] = y - height / 2; // Center vertically
      targetPositions[i * 3 + 2] = dist * Math.sin(angle);

      randoms[i] = Math.random();
      sizes[i] = Math.random() * 2.0 + 0.5;
    }

    return {
      particles: chaosPositions, // Initial buffer
      attributes: {
        aChaosPos: new THREE.BufferAttribute(chaosPositions, 3),
        aTargetPos: new THREE.BufferAttribute(targetPositions, 3),
        aRandom: new THREE.BufferAttribute(randoms, 1),
        aSize: new THREE.BufferAttribute(sizes, 1)
      }
    };
  }, [count]);

  useFrame((state, delta) => {
    // Smooth lerp for global progress
    const speed = mode === 'FORMED' ? 0.8 : 1.2;
    progressRef.current = THREE.MathUtils.damp(progressRef.current, targetProgress, speed, delta);
    
    if (materialRef.current) {
      materialRef.current.uTime = state.clock.elapsedTime;
      materialRef.current.uProgress = progressRef.current;
    }
    
    if (pointsRef.current) {
        pointsRef.current.rotation.y = state.clock.elapsedTime * 0.05;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" {...attributes.aChaosPos} />
        <bufferAttribute attach="attributes-aChaosPos" {...attributes.aChaosPos} />
        <bufferAttribute attach="attributes-aTargetPos" {...attributes.aTargetPos} />
        <bufferAttribute attach="attributes-aRandom" {...attributes.aRandom} />
        <bufferAttribute attach="attributes-aSize" {...attributes.aSize} />
      </bufferGeometry>
      {/* @ts-ignore */}
      <foliageMaterial 
        ref={materialRef} 
        transparent 
        depthWrite={false} 
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function Ornaments({ count = 300, mode, type = 'ball' }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  
  // Store simulation state
  const data = useMemo(() => {
    return new Array(count).fill(0).map((_, i) => {
        const height = 18;
        const baseRadius = 7;
        
        // Target: Surface of cone
        const y = Math.random() * height - (height/2);
        const normY = (y + height/2) / height; // 0 to 1
        const r = baseRadius * (1 - normY) * 0.9; // Slightly inside foliage
        const theta = Math.random() * Math.PI * 2;

        const target = new THREE.Vector3(
            r * Math.cos(theta),
            y,
            r * Math.sin(theta)
        );

        // Chaos: Random placement
        const chaos = new THREE.Vector3(
            (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 40
        );
        
        // Type specific physics
        const weight = type === 'gift' ? 0.5 : (type === 'ball' ? 2.0 : 4.0);
        const scale = type === 'gift' ? 0.8 : (Math.random() * 0.5 + 0.3);
        const color = type === 'gift' ? RED_COLOR : (Math.random() > 0.6 ? GOLD_COLOR : (Math.random() > 0.5 ? RED_COLOR : new THREE.Color('#silver')));

        return {
            current: chaos.clone(),
            target: target,
            chaos: chaos,
            speed: Math.random() * 0.5 + 0.5,
            weight: weight,
            scale: scale,
            color: color,
            rotationAxis: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize(),
            rotationSpeed: Math.random()
        };
    });
  }, [count, type]);

  useFrame((state, delta) => {
    if (!meshRef.current) return;

    const isFormed = mode === 'FORMED';
    
    // Animate instances
    data.forEach((obj, i) => {
        const dest = isFormed ? obj.target : obj.chaos;
        
        // Physics lerp based on weight
        const alpha = Math.min(delta * obj.weight * obj.speed, 1);
        obj.current.lerp(dest, alpha);

        dummy.position.copy(obj.current);
        
        // Rotate ornaments
        dummy.rotation.x += obj.rotationSpeed * delta;
        dummy.rotation.y += obj.rotationSpeed * delta;
        
        // Add global tree rotation
        const treeRot = state.clock.elapsedTime * 0.05;
        const x = dummy.position.x;
        const z = dummy.position.z;
        dummy.position.x = x * Math.cos(treeRot) - z * Math.sin(treeRot);
        dummy.position.z = x * Math.sin(treeRot) + z * Math.cos(treeRot);
        dummy.rotation.y += treeRot;

        dummy.scale.setScalar(obj.scale);
        dummy.updateMatrix();
        
        meshRef.current.setMatrixAt(i, dummy.matrix);
        meshRef.current.setColorAt(i, obj.color);
    });
    
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  });

  const geometry = type === 'gift' 
    ? new THREE.BoxGeometry(1, 1, 1) 
    : new THREE.SphereGeometry(1, 16, 16);

  return (
    <instancedMesh ref={meshRef} args={[geometry, null, count]} castShadow receiveShadow>
       <meshStandardMaterial 
            roughness={0.1} 
            metalness={0.9} 
            envMapIntensity={1.5}
            color={new THREE.Color(1,1,1)}
       />
    </instancedMesh>
  );
}

function StarTopper({ mode }) {
    const ref = useRef<THREE.Group>(null);
    const pos = useRef(new THREE.Vector3(0, 50, 0)); // Start high
    const target = new THREE.Vector3(0, 9.5, 0); // Tree top
    const chaos = new THREE.Vector3(0, 40, 0);

    useFrame((state, delta) => {
        if (!ref.current) return;
        const dest = mode === 'FORMED' ? target : chaos;
        pos.current.lerp(dest, delta * 1.5);
        
        ref.current.position.copy(pos.current);
        ref.current.rotation.y += delta;
        ref.current.rotation.z = Math.sin(state.clock.elapsedTime * 2) * 0.1;
        
        const treeRot = state.clock.elapsedTime * 0.05;
        ref.current.rotation.y += treeRot;
    });

    return (
        <group ref={ref}>
            <mesh>
                <octahedronGeometry args={[1.5, 0]} />
                <meshStandardMaterial color={GOLD_COLOR} emissive={GOLD_COLOR} emissiveIntensity={2} toneMapped={false} />
            </mesh>
            <pointLight distance={10} intensity={5} color={GOLD_COLOR} />
        </group>
    );
}

function ResponsiveCamera() {
    const { camera, size } = useThree();
    
    useEffect(() => {
        const aspect = size.width / size.height;
        // Adjust camera position based on aspect ratio to fit the tree (approx height 20)
        // If portrait (aspect < 1), we need to be further back
        if (aspect < 1) {
            camera.position.z = 55;
        } else {
            camera.position.z = 35;
        }
        camera.updateProjectionMatrix();
    }, [size, camera]);
    
    return null;
}

function Scene() {
  const [mode, setMode] = useState('CHAOS');
  
  // Track mouse down position to distinguish between click and drag
  const mouseDownRef = useRef({ x: 0, y: 0 });

  const handlePointerDown = (e: React.PointerEvent) => {
    mouseDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const dx = e.clientX - mouseDownRef.current.x;
    const dy = e.clientY - mouseDownRef.current.y;
    // Calculate distance moved
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    // If movement is small (less than 5 pixels), treat as a click
    if (distance < 5) {
      setMode(m => m === 'CHAOS' ? 'FORMED' : 'CHAOS');
    }
  };

  return (
    <div 
        className="relative w-full h-full cursor-pointer select-none"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
    >
      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 0, 35], fov: 45 }}>
        <color attach="background" args={['#000500']} />
        
        <ResponsiveCamera />

        {/* Cinematic Lighting */}
        <ambientLight intensity={0.2} />
        <spotLight position={[20, 50, 20]} angle={0.25} penumbra={1} intensity={50} castShadow color="#fffaed" />
        <pointLight position={[-10, 0, -10]} intensity={10} color="#004225" />
        
        {/* Environment Reflections */}
        <Environment preset="city" />

        <group position={[0, -5, 0]}>
            <Foliage mode={mode} count={12000} />
            <Ornaments mode={mode} count={250} type="ball" />
            <Ornaments mode={mode} count={40} type="gift" />
            <StarTopper mode={mode} />
        </group>

        {/* Floating Sparkles for Atmosphere */}
        <Sparkles count={200} scale={30} size={5} speed={0.4} opacity={0.5} color={GOLD_COLOR} />

        {/* Post Processing for the "Luxury" Bloom */}
        <EffectComposer>
            <Bloom luminanceThreshold={0.8} mipmapBlur intensity={1.5} radius={0.6} />
            <Vignette eskil={false} offset={0.1} darkness={1.1} />
            <Noise opacity={0.02} />
        </EffectComposer>

        <OrbitControls 
            enablePan={false} 
            minPolarAngle={Math.PI / 4} 
            maxPolarAngle={Math.PI / 1.8}
            minDistance={15}
            maxDistance={80}
            autoRotate
            autoRotateSpeed={0.5}
        />
      </Canvas>

      {/* UI Overlay */}
      <div className="absolute top-0 left-0 w-full pointer-events-none pt-16 flex justify-center z-10">
        <h1 className="rainbow-text text-3xl md:text-6xl font-bold tracking-widest uppercase drop-shadow-2xl font-serif text-center px-4">
           Merry Christmas!
        </h1>
      </div>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<Scene />);