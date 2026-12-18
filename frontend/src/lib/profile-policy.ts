import type { ProfileCatalogs, UserProfile } from '../api/rrhh';

export const isProfileValueEmpty = (value: unknown) => value == null || (typeof value === 'string' && !value.trim());

type CorrectionField = {
  key: string;
  label: string;
  value: string | number | null;
  type: 'text' | 'email' | 'date' | 'number';
  options?: { id: string | number; name: string }[] | undefined;
};

export function profileCorrectionFields(profile: UserProfile, catalogs?: ProfileCatalogs): CorrectionField[] {
  const field = (key: keyof UserProfile, label: string, type: CorrectionField['type'] = 'text', options?: CorrectionField['options']): CorrectionField => ({ key, label, type, options, value: profile[key] as string | number | null });
  const fields = [
    field('display_name', 'Nombre y apellido'), field('email', 'Correo', 'email'), field('phone', 'Teléfono'),
    field('birth_date', 'Fecha de nacimiento', 'date'),
    field('gender', 'Género', 'text', ['Femenino', 'Masculino', 'No binario', 'Otro'].map(id => ({id, name: id}))),
    field('address', 'Domicilio'), field('province', 'Provincia'), field('postal_code', 'Código postal'),
    field('driver_license', 'Licencia de conducir'), field('document_number', 'DNI'), field('cuil', 'CUIL'), field('employee_number', 'Legajo'),
  ];
  if (profile.employee_id) fields.push(
    field('company_id', 'Empresa', 'number', catalogs?.companies ?? []),
    field('sector_id', 'Sector', 'number', catalogs?.sectors ?? []),
    field('position_id', 'Puesto', 'number', catalogs?.positions ?? []),
    field('schedule_id', 'Jornada', 'number', catalogs?.schedules ?? []),
    field('workday_hours', 'Horas de jornada', 'number'), field('start_date', 'Fecha de ingreso', 'date'),
  );
  for (const extra of catalogs?.employee_fields ?? []) {
    if (!extra.read_only) fields.push({key: `employee_data.${extra.column}`, label: `${extra.label} (${extra.column})`, value: profile.employee_data[extra.column] ?? null, type: extra.type === 'date' ? 'date' : 'text'});
  }
  return fields.filter(item => !isProfileValueEmpty(item.value));
}
