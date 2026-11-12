import { IsUUID } from 'class-validator';

/** Corpo de POST /admins: { "aadObjectId": "6f1e2a3b-..." } */
export class AddAdminDto {
  @IsUUID(undefined, { message: 'aadObjectId deve ser um UUID.' })
  aadObjectId: string;
}
