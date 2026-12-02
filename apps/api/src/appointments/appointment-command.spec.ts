import { readAppointmentCommand } from './appointment-command';

describe('readAppointmentCommand', () => {
  it('requires an explicit appointment choice and confirmation', () => {
    expect(readAppointmentCommand(['Quiero reservar una cita'])).toEqual({ action: 'offer' });
    expect(readAppointmentCommand(['Elegir reserva 01AB23CD'])).toEqual({ action: 'select', code: '01ab23cd' });
    expect(readAppointmentCommand(['Confirmar reserva 01ab23cd.'])).toEqual({ action: 'confirm', code: '01ab23cd' });
    expect(readAppointmentCommand(['Consultar reserva 01AB23CD'])).toEqual({ action: 'status', code: '01ab23cd' });
    expect(readAppointmentCommand(['Sí, confirmo'])).toEqual({ action: 'clarify_follow_up' });
    expect(readAppointmentCommand(['Quiero reservar el producto'])).toBeUndefined();
    expect(readAppointmentCommand(['Confirmar reserva'])).toBeUndefined();
  });

  it('never executes a command embedded in a multi-message batch', () => {
    expect(readAppointmentCommand(['Confirmar reserva 01AB23CD', 'En realidad quiero comprar'])).toEqual({ action: 'clarify' });
  });
});
