import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';

import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import {
  postalCodes,
  products,
  shoppingListItems,
  shoppingLists,
} from '../database/schema';
import { AddShoppingListItemDto } from './dto/add-shopping-list-item.dto';
import { CreateShoppingListDto } from './dto/create-shopping-list.dto';
import { UpdateShoppingListItemDto } from './dto/update-shopping-list-item.dto';
import { UpdateShoppingListDto } from './dto/update-shopping-list.dto';
import { DuplicateShoppingListDto } from './dto/duplicate-shopping-list.dto';

@Injectable()
export class ShoppingListsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
  ) {}

  async create(dto: CreateShoppingListDto) {
    const postalCode =
      dto.postalCode ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const postalCodeRow = await this.findPostalCodeOrFail(postalCode);
    const now = new Date();

    const [shoppingList] = await this.db
      .insert(shoppingLists)
      .values({
        postalCodeId: postalCodeRow.id,
        name: dto.name,
        description: dto.description,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return shoppingList;
  }

  async findAll() {
    const lists = await this.db
      .select({
        id: shoppingLists.id,
        name: shoppingLists.name,
        description: shoppingLists.description,
        status: shoppingLists.status,
        postalCode: postalCodes.code,
        createdAt: shoppingLists.createdAt,
        updatedAt: shoppingLists.updatedAt,
      })
      .from(shoppingLists)
      .leftJoin(postalCodes, eq(shoppingLists.postalCodeId, postalCodes.id))
      .orderBy(desc(shoppingLists.updatedAt));

    if (lists.length === 0) {
      return [];
    }

    const listIds = lists.map((list) => list.id);

    const items = await this.db
      .select({
        shoppingListId: shoppingListItems.shoppingListId,
        priceSnapshotCents: shoppingListItems.priceSnapshotCents,
        currentPriceCents: shoppingListItems.currentPriceCents,
        quantity: shoppingListItems.quantity,
        checked: shoppingListItems.checked,
      })
      .from(shoppingListItems)
      .where(inArray(shoppingListItems.shoppingListId, listIds));

    const itemsByListId = new Map<
      string,
      {
        priceSnapshotCents: number;
        currentPriceCents: number | null;
        quantity: number;
        checked: boolean;
      }[]
    >();

    for (const item of items) {
      const currentItems = itemsByListId.get(item.shoppingListId) ?? [];

      currentItems.push({
        priceSnapshotCents: item.priceSnapshotCents,
        currentPriceCents: item.currentPriceCents,
        quantity: item.quantity,
        checked: item.checked,
      });

      itemsByListId.set(item.shoppingListId, currentItems);
    }

    return lists.map((list) => ({
      ...list,
      summary: this.buildSummary(itemsByListId.get(list.id) ?? []),
    }));
  }

  async findOne(id: string) {
    const [shoppingList] = await this.db
      .select({
        id: shoppingLists.id,
        name: shoppingLists.name,
        description: shoppingLists.description,
        status: shoppingLists.status,
        postalCodeId: shoppingLists.postalCodeId,
        postalCode: postalCodes.code,
        createdAt: shoppingLists.createdAt,
        updatedAt: shoppingLists.updatedAt,
      })
      .from(shoppingLists)
      .leftJoin(postalCodes, eq(shoppingLists.postalCodeId, postalCodes.id))
      .where(eq(shoppingLists.id, id))
      .limit(1);

    if (!shoppingList) {
      throw new NotFoundException('Shopping list not found');
    }

    const items = await this.db
      .select({
        id: shoppingListItems.id,
        productId: shoppingListItems.productId,
        nameSnapshot: shoppingListItems.nameSnapshot,
        priceSnapshotCents: shoppingListItems.priceSnapshotCents,
        currentPriceCents: shoppingListItems.currentPriceCents,
        quantity: shoppingListItems.quantity,
        checked: shoppingListItems.checked,
        sortOrder: shoppingListItems.sortOrder,
        notes: shoppingListItems.notes,
        productName: products.name,
        productDisplayName: products.displayName,
        productThumbnailUrl: products.thumbnailUrl,
        productPriceCents: products.priceCents,
        productUnitPriceCents: products.unitPriceCents,
        productUnitName: products.unitName,
        createdAt: shoppingListItems.createdAt,
        updatedAt: shoppingListItems.updatedAt,
      })
      .from(shoppingListItems)
      .leftJoin(products, eq(shoppingListItems.productId, products.id))
      .where(eq(shoppingListItems.shoppingListId, id))
      .orderBy(
        asc(shoppingListItems.sortOrder),
        asc(shoppingListItems.createdAt),
      );

    return {
      ...shoppingList,
      items: items.map((item) => ({
        ...item,
        priceSnapshot: this.centsToEuros(item.priceSnapshotCents),
        currentPrice:
          item.currentPriceCents === null
            ? null
            : this.centsToEuros(item.currentPriceCents),
        productPrice:
          item.productPriceCents === null
            ? null
            : this.centsToEuros(item.productPriceCents),
        totalSnapshot: this.centsToEuros(
          item.priceSnapshotCents * item.quantity,
        ),
        totalCurrent:
          item.currentPriceCents === null
            ? null
            : this.centsToEuros(item.currentPriceCents * item.quantity),
      })),
      summary: this.buildSummary(items),
    };
  }

  async update(id: string, dto: UpdateShoppingListDto) {
    await this.ensureShoppingListExists(id);

    const [updated] = await this.db
      .update(shoppingLists)
      .set({
        ...dto,
        updatedAt: new Date(),
      })
      .where(eq(shoppingLists.id, id))
      .returning();

    return updated;
  }

  async addItem(shoppingListId: string, dto: AddShoppingListItemDto) {
    const shoppingList = await this.getShoppingListEntityOrFail(shoppingListId);

    const [product] = await this.db
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, dto.productId),
          eq(products.postalCodeId, shoppingList.postalCodeId!),
          eq(products.isActive, true),
        ),
      )
      .limit(1);

    if (!product) {
      throw new NotFoundException('Product not found for this shopping list');
    }

    const quantityToAdd = dto.quantity ?? 1;
    const now = new Date();

    const [existingItem] = await this.db
      .select()
      .from(shoppingListItems)
      .where(
        and(
          eq(shoppingListItems.shoppingListId, shoppingListId),
          eq(shoppingListItems.productId, product.id),
        ),
      )
      .limit(1);

    if (existingItem) {
      const [updatedItem] = await this.db
        .update(shoppingListItems)
        .set({
          quantity: existingItem.quantity + quantityToAdd,
          currentPriceCents: product.priceCents,
          checked: false,
          notes: dto.notes ?? existingItem.notes,
          updatedAt: now,
        })
        .where(eq(shoppingListItems.id, existingItem.id))
        .returning();

      await this.touchShoppingList(shoppingListId);

      return this.mapShoppingListItemResponse(updatedItem);
    }

    const [item] = await this.db
      .insert(shoppingListItems)
      .values({
        shoppingListId,
        productId: product.id,
        nameSnapshot: product.displayName ?? product.name,
        priceSnapshotCents: product.priceCents,
        currentPriceCents: product.priceCents,
        quantity: quantityToAdd,
        checked: false,
        sortOrder: 0,
        notes: dto.notes,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await this.touchShoppingList(shoppingListId);

    return this.mapShoppingListItemResponse(item);
  }

  async updateItem(
    shoppingListId: string,
    itemId: string,
    dto: UpdateShoppingListItemDto,
  ) {
    await this.ensureShoppingListExists(shoppingListId);

    const [item] = await this.db
      .update(shoppingListItems)
      .set({
        ...dto,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(shoppingListItems.id, itemId),
          eq(shoppingListItems.shoppingListId, shoppingListId),
        ),
      )
      .returning();

    if (!item) {
      throw new NotFoundException('Shopping list item not found');
    }

    await this.touchShoppingList(shoppingListId);

    return item;
  }

  async removeItem(shoppingListId: string, itemId: string) {
    await this.ensureShoppingListExists(shoppingListId);

    const [deleted] = await this.db
      .delete(shoppingListItems)
      .where(
        and(
          eq(shoppingListItems.id, itemId),
          eq(shoppingListItems.shoppingListId, shoppingListId),
        ),
      )
      .returning();

    if (!deleted) {
      throw new NotFoundException('Shopping list item not found');
    }

    await this.touchShoppingList(shoppingListId);

    return {
      deleted: true,
      id: itemId,
    };
  }

  async refreshPrices(id: string) {
    await this.ensureShoppingListExists(id);

    const now = new Date();

    const items = await this.db
      .select({
        itemId: shoppingListItems.id,
        productId: shoppingListItems.productId,
        nameSnapshot: shoppingListItems.nameSnapshot,
        previousCurrentPriceCents: shoppingListItems.currentPriceCents,
        productPriceCents: products.priceCents,
      })
      .from(shoppingListItems)
      .innerJoin(products, eq(shoppingListItems.productId, products.id))
      .where(eq(shoppingListItems.shoppingListId, id));

    const changes: {
      itemId: string;
      productId: string | null;
      name: string;
      previousPriceCents: number | null;
      currentPriceCents: number;
      differenceCents: number | null;
      previousPrice: number | null;
      currentPrice: number;
      difference: number | null;
    }[] = [];

    for (const item of items) {
      await this.db
        .update(shoppingListItems)
        .set({
          currentPriceCents: item.productPriceCents,
          updatedAt: now,
        })
        .where(eq(shoppingListItems.id, item.itemId));

      const differenceCents =
        item.previousCurrentPriceCents === null
          ? null
          : item.productPriceCents - item.previousCurrentPriceCents;

      changes.push({
        itemId: item.itemId,
        productId: item.productId,
        name: item.nameSnapshot,
        previousPriceCents: item.previousCurrentPriceCents,
        currentPriceCents: item.productPriceCents,
        differenceCents,
        previousPrice:
          item.previousCurrentPriceCents === null
            ? null
            : this.centsToEuros(item.previousCurrentPriceCents),
        currentPrice: this.centsToEuros(item.productPriceCents),
        difference:
          differenceCents === null ? null : this.centsToEuros(differenceCents),
      });
    }

    await this.touchShoppingList(id);

    return {
      shoppingListId: id,
      updatedItems: items.length,
      changedItems: changes.filter(
        (change) =>
          change.differenceCents !== null && change.differenceCents !== 0,
      ),
      list: await this.findOne(id),
    };
  }

  async archive(id: string) {
    await this.ensureShoppingListExists(id);

    const [updated] = await this.db
      .update(shoppingLists)
      .set({
        status: 'archived',
        updatedAt: new Date(),
      })
      .where(eq(shoppingLists.id, id))
      .returning();

    return updated;
  }

  async restore(id: string) {
    await this.ensureShoppingListExists(id);

    const [updated] = await this.db
      .update(shoppingLists)
      .set({
        status: 'active',
        updatedAt: new Date(),
      })
      .where(eq(shoppingLists.id, id))
      .returning();

    return updated;
  }

  async remove(id: string) {
    await this.ensureShoppingListExists(id);

    const [deleted] = await this.db
      .delete(shoppingLists)
      .where(eq(shoppingLists.id, id))
      .returning({
        id: shoppingLists.id,
      });

    return {
      deleted: true,
      id: deleted.id,
    };
  }

  async duplicate(id: string, dto: DuplicateShoppingListDto) {
    const sourceList = await this.getShoppingListEntityOrFail(id);

    const now = new Date();

    const [duplicatedList] = await this.db
      .insert(shoppingLists)
      .values({
        postalCodeId: sourceList.postalCodeId,
        name: dto.name?.trim() || `${sourceList.name} (copia)`,
        description: sourceList.description,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const sourceItems = await this.db
      .select()
      .from(shoppingListItems)
      .where(eq(shoppingListItems.shoppingListId, id))
      .orderBy(
        asc(shoppingListItems.sortOrder),
        asc(shoppingListItems.createdAt),
      );

    if (sourceItems.length > 0) {
      await this.db.insert(shoppingListItems).values(
        sourceItems.map((item) => ({
          shoppingListId: duplicatedList.id,
          productId: item.productId,
          nameSnapshot: item.nameSnapshot,
          priceSnapshotCents: item.priceSnapshotCents,
          currentPriceCents: item.currentPriceCents,
          quantity: item.quantity,
          checked: (dto.resetChecked ?? true) ? false : item.checked,
          sortOrder: item.sortOrder,
          notes: item.notes,
          createdAt: now,
          updatedAt: now,
        })),
      );
    }

    return this.findOne(duplicatedList.id);
  }

  async clearCheckedItems(id: string) {
    await this.ensureShoppingListExists(id);

    const deletedItems = await this.db
      .delete(shoppingListItems)
      .where(
        and(
          eq(shoppingListItems.shoppingListId, id),
          eq(shoppingListItems.checked, true),
        ),
      )
      .returning({
        id: shoppingListItems.id,
        nameSnapshot: shoppingListItems.nameSnapshot,
      });

    await this.touchShoppingList(id);

    return {
      shoppingListId: id,
      deletedCount: deletedItems.length,
      deletedItems,
      list: await this.findOne(id),
    };
  }

  private async findPostalCodeOrFail(code: string) {
    const [postalCodeRow] = await this.db
      .select()
      .from(postalCodes)
      .where(eq(postalCodes.code, code))
      .limit(1);

    if (!postalCodeRow) {
      throw new NotFoundException('Postal code not synchronized');
    }

    return postalCodeRow;
  }

  private async ensureShoppingListExists(id: string): Promise<void> {
    const [shoppingList] = await this.db
      .select({ id: shoppingLists.id })
      .from(shoppingLists)
      .where(eq(shoppingLists.id, id))
      .limit(1);

    if (!shoppingList) {
      throw new NotFoundException('Shopping list not found');
    }
  }

  private async getShoppingListEntityOrFail(id: string) {
    const [shoppingList] = await this.db
      .select()
      .from(shoppingLists)
      .where(eq(shoppingLists.id, id))
      .limit(1);

    if (!shoppingList) {
      throw new NotFoundException('Shopping list not found');
    }

    return shoppingList;
  }

  private async touchShoppingList(id: string): Promise<void> {
    await this.db
      .update(shoppingLists)
      .set({
        updatedAt: new Date(),
      })
      .where(eq(shoppingLists.id, id));
  }

  private buildSummary(
    items: {
      priceSnapshotCents: number;
      currentPriceCents: number | null;
      quantity: number;
      checked: boolean;
    }[],
  ) {
    const totalItems = items.length;
    const checkedItems = items.filter((item) => item.checked).length;

    const totalSnapshotCents = items.reduce(
      (sum, item) => sum + item.priceSnapshotCents * item.quantity,
      0,
    );

    const totalCurrentCents = items.reduce(
      (sum, item) =>
        sum +
        (item.currentPriceCents ?? item.priceSnapshotCents) * item.quantity,
      0,
    );

    return {
      totalItems,
      checkedItems,
      pendingItems: totalItems - checkedItems,
      totalSnapshot: this.centsToEuros(totalSnapshotCents),
      totalCurrent: this.centsToEuros(totalCurrentCents),
      difference: this.centsToEuros(totalCurrentCents - totalSnapshotCents),
    };
  }

  private centsToEuros(cents: number): number {
    return Number((cents / 100).toFixed(2));
  }

  private mapShoppingListItemResponse(item: {
    priceSnapshotCents: number;
    currentPriceCents: number | null;
  }) {
    return {
      ...item,
      priceSnapshot: this.centsToEuros(item.priceSnapshotCents),
      currentPrice:
        item.currentPriceCents === null
          ? null
          : this.centsToEuros(item.currentPriceCents),
    };
  }
}
