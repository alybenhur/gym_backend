import { estimate1rm } from './workouts.service';

describe('estimate1rm (Epley)', () => {
  it('con una repetición es el mismo peso', () => {
    expect(estimate1rm(100, 1)).toBe(100);
  });

  it('suma un treintavo del peso por repetición', () => {
    expect(estimate1rm(60, 10)).toBeCloseTo(80);
    expect(estimate1rm(50, 6)).toBeCloseTo(60);
  });
});
