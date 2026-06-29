import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CategoriesService } from './categories.service';
import { CategoryProductsQueryDto } from './dto/category-products-query.dto';
import { ListCategoriesQueryDto } from './dto/list-categories-query.dto';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar categorías sincronizadas',
  })
  findAll(@Query() query: ListCategoriesQueryDto) {
    return this.categoriesService.findAll(query);
  }

  @Get('tree')
  @ApiOperation({
    summary: 'Obtener árbol de categorías sincronizadas',
  })
  findTree(@Query() query: ListCategoriesQueryDto) {
    return this.categoriesService.findTree(query);
  }

  @Get(':id/products')
  @ApiOperation({
    summary: 'Listar productos de una categoría',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno de la categoría.',
  })
  findProducts(
    @Param('id') id: string,
    @Query() query: CategoryProductsQueryDto,
  ) {
    return this.categoriesService.findProducts(id, query);
  }
}
