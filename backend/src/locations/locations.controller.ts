import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { findNigerianState, listNigerianStates } from './data/nigeria-states-lgas.data';

@Controller('locations')
@ApiTags('Locations')
export class LocationsController {
  @Get('states')
  @ApiOperation({ summary: 'List all 37 Nigerian states (including FCT Abuja) and their 774 LGAs (public)' })
  @ApiQuery({ name: 'search', required: false, description: 'Filter by state name, code, alias, or LGA' })
  @ApiOkResponse({ description: 'Catalog of Nigerian states and LGAs' })
  listStates(@Query('search') search?: string) {
    return listNigerianStates(search);
  }

  @Get('states/:state/lgas')
  @ApiOperation({ summary: 'List LGAs for a given Nigerian state (by code, name, or FCT/Abuja alias)' })
  @ApiParam({ name: 'state', example: 'Lagos', description: 'State code (e.g. LA, FC), name (e.g. Lagos), or alias (e.g. FCT, Abuja)' })
  @ApiOkResponse({ description: 'LGAs belonging to the requested Nigerian state' })
  @ApiNotFoundResponse({ description: 'Nigerian state not found' })
  listStateLgas(@Param('state') state: string) {
    const match = findNigerianState(state);
    if (!match) {
      throw new NotFoundException(`Nigerian state "${state}" was not found.`);
    }
    return {
      state: { code: match.code, name: match.name },
      total: match.lgas.length,
      lgas: [...match.lgas],
    };
  }
}
