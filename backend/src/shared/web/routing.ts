/**
 * Route decorators with Spring MVC's defaults. Nest answers POST with 201 unless told otherwise;
 * Spring answered 200 unless the handler had @ResponseStatus. This `Post` defaults to 200 and keeps
 * an explicit @HttpCode (above or below it).
 */
import { HttpCode, Post as NestPost } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';

export function Post(path?: string): MethodDecorator {
  return (target, key, descriptor) => {
    NestPost(path)(target, key, descriptor);
    if (Reflect.getMetadata(HTTP_CODE_METADATA, descriptor.value as object) === undefined) {
      HttpCode(200)(target, key, descriptor);
    }
  };
}
