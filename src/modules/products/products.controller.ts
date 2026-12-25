import {
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { catalogConfig } from '../../config/catalog.config.js';
import { ListProductsQueryDto } from './dto/list-products.query.dto.js';
import { ProductPageDto } from './dto/product-page.dto.js';
import { ProductDto } from './dto/product.dto.js';
import { ProductsService } from './products.service.js';
import { ProductMapper } from './mappers/product.mapper.js';

@ApiTags('products')
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    @Inject(catalogConfig.KEY)
    private readonly catalog: ConfigType<typeof catalogConfig>,
    private readonly mapper: ProductMapper,
  ) {}

  @Get()
  @ApiOperation({ operationId: 'listProducts' })
  @ApiOkResponse({ type: ProductPageDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiInternalServerErrorResponse({ type: ErrorResponseDto })
  async list(
    @Query() query: ListProductsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProductPageDto> {
    const page = await this.productsService.list(query);
    this.setCacheControl(res);
    return page;
  }

  @Get(':productId')
  @ApiOperation({ operationId: 'getProduct' })
  @ApiOkResponse({ type: ProductDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiInternalServerErrorResponse({ type: ErrorResponseDto })
  async get(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProductDto> {
    const product = await this.productsService.get(productId);
    this.setCacheControl(res);
    return product;
  }

  // Set only after the service succeeds so errors (e.g. 404) are never cached by the CDN.
  // @Header() takes static values only; move to an interceptor once more modules are cached.
  private setCacheControl(res: Response): void {
    res.setHeader('Cache-Control', this.catalog.cacheControl);
  }
}
