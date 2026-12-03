import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { MAX_CUSTOM_TEXT_LENGTH } from '../domain/message';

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

/**
 * Corpo de PUT /agenda/message: a mensagem daquele item, só naquele dia.
 * Ex.: { "date": "2026-12-08", "key": "t:…:…", "text": "Parabéns, @Victor Almeida! 🎂" }
 */
export class AgendaMessageDto extends AgendaAiPreviewDto {
  @IsString()
  @IsNotEmpty({ message: 'Escreva a mensagem.' })
  @MaxLength(MAX_CUSTOM_TEXT_LENGTH, {
    message: `A mensagem pode ter no máximo ${MAX_CUSTOM_TEXT_LENGTH} caracteres.`,
  })
  text!: string;
}
