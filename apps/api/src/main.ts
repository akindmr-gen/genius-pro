import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";

(BigInt.prototype as any).toJSON = function () { return this.toString(); };

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: { origin: true, credentials: true } });
  app.setGlobalPrefix("api");
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle("Genius Pro API").setVersion("0.1").addBearerAuth().build());
  SwaggerModule.setup("docs", app, doc);
  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`API http://localhost:${port}/api  ·  docs http://localhost:${port}/docs`);
}
bootstrap();
