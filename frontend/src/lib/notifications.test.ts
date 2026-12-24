import {expect,test} from 'vitest';
import {notificationDate,notificationTarget} from './notifications';

test('sólo admite destinos internos sin caracteres que cambien el origen',()=>{
  for(const value of [null,undefined,'https://example.invalid','//example.invalid','/\\example.invalid','/\n/example.invalid','/\texample.invalid'])expect(notificationTarget(value)).toBeNull();
  expect(notificationTarget('/vacaciones?vista=personal')).toBe('/vacaciones?vista=personal');
  expect(notificationTarget('/noticias/12')).toBe('/noticias/12');
});

test('muestra fechas de Argentina y controla fechas inválidas',()=>{
  expect(notificationDate('2026-12-24T02:00:00Z')).toContain('23');
  expect(notificationDate('invalid')).toBe('Fecha no disponible');
});
