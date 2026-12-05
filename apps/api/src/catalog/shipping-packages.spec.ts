import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CatalogService } from './catalog.service';
import { ShippingPackageDto } from './dto/shipping-package.dto';
import { CreateProductDto } from './dto/create-product.dto';
import type { PrismaService } from '../prisma/prisma.service';
import type { PlanLimitsService } from '../billing/plan-limits.service';
import type { MediaService } from './media.service';
const input = { name: 'Caja', lengthMm: 220, widthMm: 137, heightMm: 42, weightGrams: 100, isDefault: true };
function setup() {
 const tx = { $queryRaw: jest.fn().mockResolvedValue([]), shippingPackage: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({count:1}), create: jest.fn().mockResolvedValue({id:'p',...input}), deleteMany: jest.fn().mockResolvedValue({count:1}) }, product: { updateMany: jest.fn().mockResolvedValue({count:1}) } };
 const prisma = { ...tx, $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
 return { tx, service: new CatalogService(prisma as unknown as PrismaService, {} as PlanLimitsService, {} as MediaService) };
}
describe('Shipping packages', () => {
 it('rejects invalid dimensions, weight and empty names', async () => {
  expect(await validate(plainToInstance(ShippingPackageDto, {...input, lengthMm: 0, weightGrams: -1, name:''}))).toHaveLength(3);
 });
 it('accepts a valid package', async () => { expect(await validate(plainToInstance(ShippingPackageDto,input))).toHaveLength(0); });
 it('validates actual ISO country codes', async () => {
  const errors = await validate(plainToInstance(CreateProductDto,{countryOfOrigin:'XX'}));
  expect(errors.some(e => e.property === 'countryOfOrigin')).toBe(true);
 });
 it('lists only authenticated tenant packages', async () => {
  const {tx, service} = setup(); await service.listShippingPackages('a');
  expect(tx.shippingPackage.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:'a'}}));
 });
 it('serializes default changes and clears only this tenant default', async () => {
  const {tx, service} = setup(); await service.saveShippingPackage('a', input);
  expect(tx.$queryRaw).toHaveBeenCalledWith(expect.any(Array), 'a');
  expect(tx.shippingPackage.updateMany).toHaveBeenCalledWith({where:{tenantId:'a'},data:{isDefault:false}});
  expect(tx.shippingPackage.create).toHaveBeenCalledWith({data:{...input,tenantId:'a'}});
 });
 it('rejects editing another tenant package before clearing defaults', async () => {
  const {tx, service} = setup(); await expect(service.saveShippingPackage('a',input,'foreign')).rejects.toThrow('Embalaje no encontrado');
  expect(tx.shippingPackage.findFirst).toHaveBeenCalledWith({where:{id:'foreign',tenantId:'a'}});
  expect(tx.shippingPackage.updateMany).not.toHaveBeenCalled();
 });
 it('clears selections only for the authenticated tenant when removing a package', async () => {
  const {tx, service} = setup(); await service.removeShippingPackage('a','p');
  expect(tx.product.updateMany).toHaveBeenCalledWith({where:{tenantId:'a',shippingPackageId:'p'},data:{shippingPackageId:null}});
  expect(tx.shippingPackage.deleteMany).toHaveBeenCalledWith({where:{id:'p',tenantId:'a'}});
 });
 it('rejects a foreign package in product creation before writing', async () => {
  const {service} = setup(); await expect(service.create('a',{shippingPackageId:'foreign'} as CreateProductDto)).rejects.toThrow('El embalaje seleccionado no está disponible');
 });
});
