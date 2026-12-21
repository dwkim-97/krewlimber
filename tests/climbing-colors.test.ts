import {expect, it} from 'vitest';
import {CLIMBING_COLORS, climbingColor} from '../src/consts/climbing-colors';
import {GYM_BRANDS} from '../src/consts/gym-brands';
it('classifies Korean and English aliases without confusing adjacent colors or grade labels', () => {
  for (const color of CLIMBING_COLORS) {
    expect(color.color).toMatch(/^#[\da-f]{6}$/);
    for (const name of [color.name, ...color.aliases]) expect(climbingColor(` ${name} `)?.id).toBe(color.id);
  }
  expect(climbingColor('Light Blue')?.id).toBe('sky');
  expect(climbingColor('분홍색')?.id).toBe('pink');
  expect(climbingColor('빨강색')?.id).toBe('red');
  expect(climbingColor('핑크 V5')).toBeUndefined();
  expect(climbingColor('V3')).toBeUndefined();
  expect(new Set(CLIMBING_COLORS.map(c => c.id)).size).toBe(14);
  for (const brand of GYM_BRANDS)
    for (const grade of brand.grades) expect(climbingColor(grade.name)?.color).toBe(grade.color);
});
