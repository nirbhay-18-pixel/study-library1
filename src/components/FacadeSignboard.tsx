import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

export interface FacadeSignboardProps {
  text: string;
  position: [number, number, number];
  width: number;
  height: number;
  background?: string;
  border?: string;
  color?: string;
  doubleSided?: boolean;
  fontSize?: number;
  rotationY?: number;
}

/**
 * Fixed world-aligned 3D framed architectural signboard mounted cleanly proud of wall or
 * beam surfaces. Unlike camera-facing billboard sprites, rotating the 3D camera 360° never
 * slices or clips any lettering into adjacent walls, roofs, or trim.
 */
export function FacadeSignboard({
  text,
  position,
  width,
  height,
  background = '#14353a',
  border = '#f2b75c',
  color = '#ffffff',
  doubleSided = false,
  fontSize = 68,
  rotationY = 0,
}: FacadeSignboardProps) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = border;
      ctx.lineWidth = 14;
      ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      let size = fontSize;
      ctx.font = `800 ${size}px system-ui, -apple-system, Segoe UI, Arial, sans-serif`;
      while (ctx.measureText(text).width > canvas.width - 96 && size > 28) {
        size -= 4;
        ctx.font = `800 ${size}px system-ui, -apple-system, Segoe UI, Arial, sans-serif`;
      }
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }, [background, border, color, fontSize, text]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh castShadow>
        <boxGeometry args={[width, height, 0.14]} />
        <meshStandardMaterial color={background} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0, 0.075]}>
        <planeGeometry args={[width - 0.08, height - 0.08]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {doubleSided && (
        <mesh position={[0, 0, -0.075]} rotation-y={Math.PI}>
          <planeGeometry args={[width - 0.08, height - 0.08]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
