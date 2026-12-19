#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/cd891531751731c32484719ba13532e7c1de80099ab9f13b851d6bc733c0b0d6/contract';
import endContract from '../../snapshots/cd891531751731c32484719ba13532e7c1de80099ab9f13b851d6bc733c0b0d6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d0b517df4c9deb502260c7aa11d14b7e9aaaf4f63730254b86e9f63315685ed0/contract';
import startContract from '../../snapshots/d0b517df4c9deb502260c7aa11d14b7e9aaaf4f63730254b86e9f63315685ed0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Order',
        column: col('customerEmail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Order',
        column: col('customerName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Order',
        column: col('customerPhone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Order',
        column: col('orderNumber', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'OrderItem',
        column: col('productName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'User',
        column: col('guestSessionHash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'Order',
        constraint: 'Order_orderNumber_key',
        columns: ['orderNumber'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'User',
        constraint: 'User_guestSessionHash_key',
        columns: ['guestSessionHash'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
