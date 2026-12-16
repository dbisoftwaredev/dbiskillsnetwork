import { BRAND_NAME } from './brand';
import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { readConfig } from './config';

export function setupSwagger(app: INestApplication, env: NodeJS.ProcessEnv = process.env): void {
  if (!readConfig(env).swaggerEnabled) return;

  const options = new DocumentBuilder()
    .setTitle(`${BRAND_NAME} API`)
    .setDescription(
      `Versioned API for DBI Skills Network & ${BRAND_NAME}: identity, Nigeria state/LGA locations, Telecomms/Tech/ICT categories, courses & cohorts, multi-category opportunities, direct sponsorships, passport, storage, and organization services.`,
    )
    .setVersion('1.1.0')
    .addTag('Locations', 'Nigeria 37-state & 774-LGA reference endpoints')
    .addTag('Categories', 'Telecomms, Tech, and ICT skill & program categories')
    .addTag('Programs & Courses', `${BRAND_NAME} courses, scheduled cohorts, and trainee tracking`)
    .addTag('Opportunities', 'Multi-category jobs, internships, apprenticeships, and 1-click free apply')
    .addTag('Sponsorships', 'Direct sponsorships, candidate management, visibility controls, and showcase impact reports')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, options);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
    swaggerOptions: { persistAuthorization: false },
  });
}
