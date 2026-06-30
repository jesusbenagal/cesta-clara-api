import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { AddShoppingListItemDto } from './dto/add-shopping-list-item.dto';
import { CreateShoppingListDto } from './dto/create-shopping-list.dto';
import { UpdateShoppingListItemDto } from './dto/update-shopping-list-item.dto';
import { UpdateShoppingListDto } from './dto/update-shopping-list.dto';
import { DuplicateShoppingListDto } from './dto/duplicate-shopping-list.dto';

import { ShoppingListsService } from './shopping-lists.service';

@ApiTags('shopping-lists')
@Controller('shopping-lists')
export class ShoppingListsController {
  constructor(private readonly shoppingListsService: ShoppingListsService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear lista de la compra',
  })
  create(@Body() dto: CreateShoppingListDto) {
    return this.shoppingListsService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar listas de la compra',
  })
  findAll() {
    return this.shoppingListsService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener lista de la compra con items',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  findOne(@Param('id') id: string) {
    return this.shoppingListsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar lista de la compra',
  })
  update(@Param('id') id: string, @Body() dto: UpdateShoppingListDto) {
    return this.shoppingListsService.update(id, dto);
  }

  @Post(':id/archive')
  @ApiOperation({
    summary: 'Archivar lista de la compra',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  archive(@Param('id') id: string) {
    return this.shoppingListsService.archive(id);
  }

  @Post(':id/restore')
  @ApiOperation({
    summary: 'Restaurar lista de la compra archivada',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  restore(@Param('id') id: string) {
    return this.shoppingListsService.restore(id);
  }

  @Post(':id/duplicate')
  @ApiOperation({
    summary: 'Duplicar lista de la compra',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  duplicate(@Param('id') id: string, @Body() dto: DuplicateShoppingListDto) {
    return this.shoppingListsService.duplicate(id, dto);
  }

  @Post(':id/refresh-prices')
  @ApiOperation({
    summary: 'Refrescar precios actuales de una lista',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  refreshPrices(@Param('id') id: string) {
    return this.shoppingListsService.refreshPrices(id);
  }

  @Delete(':id/checked-items')
  @ApiOperation({
    summary: 'Eliminar items marcados como comprados',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  clearCheckedItems(@Param('id') id: string) {
    return this.shoppingListsService.clearCheckedItems(id);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar lista de la compra definitivamente',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la lista.',
  })
  remove(@Param('id') id: string) {
    return this.shoppingListsService.remove(id);
  }

  @Post(':id/items')
  @ApiOperation({
    summary: 'Añadir producto a la lista',
  })
  addItem(@Param('id') id: string, @Body() dto: AddShoppingListItemDto) {
    return this.shoppingListsService.addItem(id, dto);
  }

  @Patch(':id/items/:itemId')
  @ApiOperation({
    summary: 'Actualizar item de la lista',
  })
  updateItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateShoppingListItemDto,
  ) {
    return this.shoppingListsService.updateItem(id, itemId, dto);
  }

  @Delete(':id/items/:itemId')
  @ApiOperation({
    summary: 'Eliminar item de la lista',
  })
  removeItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.shoppingListsService.removeItem(id, itemId);
  }
}
