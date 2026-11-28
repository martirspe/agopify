import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { BillingHistoryDto } from './billing-history.dto';

describe('Billing history query', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const transform = (value: Record<string, unknown>) => pipe.transform(value, { type: 'query', metatype: BillingHistoryDto });

  it('defaults the page and parses valid filters', async () => {
    await expect(transform({})).resolves.toMatchObject({ page: 1 });
    await expect(transform({ page: '2', status: 'SUCCEEDED' })).resolves.toMatchObject({ page: 2, status: 'SUCCEEDED' });
  });

  it.each([{ page: '0' }, { page: '-1' }, { page: '1.2' }, { page: '100001' }, { page: 'NaN' }, { status: 'PAID' }, { tenantId: 'other-business' }])('rejects invalid pagination, status and client tenant input: %j', async value => {
    await expect(transform(value)).rejects.toThrow(BadRequestException);
  });
});
