import { describe, it, expect } from 'vitest';
import { headingToYaw, moveVector, lerpAngle, SPEED } from '../src/player/math.js';
import { BODY } from '../src/player/character.js';

describe('movimento relativo à câmera', () => {
  it('rumo 0° (norte) anda para -z; 90° (leste) anda para +x', () => {
    const n = moveVector(headingToYaw(0), 0, 1);
    expect(n.x).toBeCloseTo(0);
    expect(n.z).toBeCloseTo(-1);
    const e = moveVector(headingToYaw(90), 0, 1);
    expect(e.x).toBeCloseTo(1);
    expect(e.z).toBeCloseTo(0);
  });

  it('direita olhando para o norte é o leste', () => {
    const r = moveVector(headingToYaw(0), 1, 0);
    expect(r.x).toBeCloseTo(1);
    expect(r.z).toBeCloseTo(0);
  });

  it('diagonal é normalizada (não corre mais rápido) e parado devolve zero', () => {
    const d = moveVector(0.3, 1, 1);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(1);
    expect(d.mag).toBe(1);
    expect(moveVector(1, 0, 0)).toEqual({ x: 0, z: 0, mag: 0 });
  });

  it('joystick parcial mantém intensidade proporcional', () => {
    expect(moveVector(0, 0, 0.4).mag).toBeCloseTo(0.4);
  });

  it('lerpAngle gira pelo menor caminho', () => {
    expect(lerpAngle(3.0, -3.0, 1)).toBeCloseTo(2 * Math.PI - 3.0);
    expect(lerpAngle(0, 1, 0.5)).toBeCloseTo(0.5);
  });

  it('velocidades e corpo em escala real', () => {
    expect(SPEED.walk).toBeGreaterThan(2.2);
    expect(SPEED.walk).toBeLessThan(3.2);
    expect(SPEED.run).toBeGreaterThan(5.5);
    expect(SPEED.run).toBeLessThan(7.5);
    expect(BODY.height).toBeCloseTo(2);
    // altura do pulo parado: v²/2g ≈ 0,4–0,7 m
    const h = (SPEED.jump ** 2) / (2 * SPEED.gravity);
    expect(h).toBeGreaterThan(0.4);
    expect(h).toBeLessThan(0.7);
  });
});
