import { IsString, Matches, MaxLength } from 'class-validator';

/**
 * Corpo de POST /agenda/ai-preview. Ex.: { "date": "2026-12-08", "key": "<key do item>" }
 * Só identifica o item: o texto, a pessoa e o estilo são lidos do banco pelo servidor.
 */
export class AgendaAiPreviewDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida.' })
  date!: string;

  @IsString()
  @MaxLength(200)
  key!: string;
}
